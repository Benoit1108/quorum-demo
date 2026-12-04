import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { memoryStore, seed, type StoredData } from '../src/store.js';

function setup(initial?: StoredData) {
  let n = 0;
  const store = memoryStore(initial);
  const app = createApp(store, () => `id${++n}`);
  const call = (method: string, path: string, user?: string, body?: unknown) =>
    app.request(`/api${path}`, {
      method,
      headers: {
        ...(user ? { Authorization: `Bearer ${user}` } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  return { store, call };
}

describe('authentication', () => {
  it('lists the users without authentication', async () => {
    const res = await setup().call('GET', '/users');
    expect(res.status).toBe(200);
    expect(await res.json()).toHaveLength(2);
  });

  it('refuses a request without a known user', async () => {
    const { call } = setup();
    expect((await call('GET', '/books')).status).toBe(401);
    expect((await call('GET', '/lists', 'mallory')).status).toBe(401);
  });
});

describe('books', () => {
  it('adds a book recorded as added by the caller', async () => {
    const { call } = setup();
    const res = await call('POST', '/books', 'bob', { title: ' Dune ', author: 'Frank Herbert' });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ id: 'id1', title: 'Dune', author: 'Frank Herbert', addedBy: 'bob' });
    expect(await (await call('GET', '/books', 'alice')).json()).toHaveLength(4);
  });

  it('refuses a book without a title or an author', async () => {
    const { call } = setup();
    expect((await call('POST', '/books', 'bob', { title: 'Dune' })).status).toBe(400);
    expect((await call('POST', '/books', 'bob', { title: '  ', author: 'x' })).status).toBe(400);
  });
});

describe('reading lists', () => {
  it('shows only the lists of the caller', async () => {
    const { call } = setup();
    const lists = (await (await call('GET', '/lists', 'alice')).json()) as { ownerId: string }[];
    expect(lists.map((l) => l.ownerId)).toEqual(['alice']);
  });

  it('creates a list owned by the caller', async () => {
    const { call } = setup();
    const res = await call('POST', '/lists', 'bob', { name: 'Holidays' });
    expect(res.status).toBe(201);
    const list = (await res.json()) as Record<string, unknown>;
    expect(list).toMatchObject({
      id: 'id1',
      ownerId: 'bob',
      name: 'Holidays',
      bookIds: [],
      visibility: 'private',
    });
    expect(list).not.toHaveProperty('shareToken');
  });

  it("answers 404 for another user's list, as for a missing one", async () => {
    const { call } = setup();
    expect((await call('GET', '/lists/l2', 'alice')).status).toBe(404);
    expect((await call('POST', '/lists/l2/books', 'alice', { bookId: 'b1' })).status).toBe(404);
    expect((await call('DELETE', '/lists/l2/books/b3', 'alice')).status).toBe(404);
    expect((await call('GET', '/lists/nope', 'alice')).status).toBe(404);
  });

  it('returns a list with its books', async () => {
    const { call } = setup();
    const list = (await (await call('GET', '/lists/l1', 'alice')).json()) as { books: { id: string }[] };
    expect(list.books.map((b) => b.id)).toEqual(['b1', 'b2']);
  });

  it('adds a book once and removes it', async () => {
    const { call, store } = setup();
    await call('POST', '/lists/l2/books', 'bob', { bookId: 'b1' });
    await call('POST', '/lists/l2/books', 'bob', { bookId: 'b1' });
    expect(store.read().lists.find((l) => l.id === 'l2')?.bookIds).toEqual(['b3', 'b1']);
    expect((await call('DELETE', '/lists/l2/books/b3', 'bob')).status).toBe(204);
    expect(store.read().lists.find((l) => l.id === 'l2')?.bookIds).toEqual(['b1']);
  });

  it('refuses an unknown book', async () => {
    const { call } = setup();
    expect((await call('POST', '/lists/l1/books', 'alice', { bookId: 'zzz' })).status).toBe(400);
  });
});

type Call = ReturnType<typeof setup>['call'];
type Json = Record<string, unknown>;

const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const NOT_FOUND = JSON.stringify({ error: 'not found' });
const UNAUTHENTICATED = JSON.stringify({ error: 'unauthenticated' });

const json = async (res: Response) => (await res.json()) as Json;
const jsonArray = async (res: Response) => (await res.json()) as Json[];
const answer = async (res: Response) => [res.status, await res.text()];

/** Shares a list as its owner and returns the token the API answered with. */
async function share(call: Call, id: string, user: string) {
  const res = await call('POST', `/lists/${id}/share`, user);
  expect(res.status).toBe(200);
  return (await json(res)).shareToken;
}

/** The seed as stored before lists had a visibility. */
function seedWithoutVisibility(): StoredData {
  const data = seed();
  const lists = data.lists.map((list) => {
    const legacy: StoredData['lists'][number] = { ...list };
    delete legacy.visibility;
    return legacy;
  });
  return { ...data, lists };
}

describe('list visibility', () => {
  it('shows every list of the seed as private, without a share token', async () => {
    const { call } = setup();
    const lists = await jsonArray(await call('GET', '/lists', 'alice'));
    const list = await json(await call('GET', '/lists/l1', 'alice'));
    expect(lists.map((l) => [l.id, l.visibility, 'shareToken' in l])).toEqual([['l1', 'private', false]]);
    expect(list.visibility).toBe('private');
    expect(list).not.toHaveProperty('shareToken');
  });

  it('reads a list stored without a visibility as private, without a share token', async () => {
    const initial = seedWithoutVisibility();
    expect(initial.lists.map((l) => 'visibility' in l)).toEqual([false, false]);
    const { call } = setup(initial);
    const list = await json(await call('GET', '/lists/l1', 'alice'));
    expect(list.visibility).toBe('private');
    expect(list).not.toHaveProperty('shareToken');
  });

  it('shares a list stored without a visibility', async () => {
    const { call } = setup(seedWithoutVisibility());
    const res = await call('POST', '/lists/l1/share', 'alice');
    expect(res.status).toBe(200);
    expect((await json(res)).shareToken).toMatch(TOKEN);
  });
});

describe('sharing a list', () => {
  it('gives a token to a list stored shared without one', async () => {
    const data = seed();
    const lists = data.lists.map((list) =>
      list.id === 'l1' ? { ...list, visibility: 'shared' as const } : list,
    );
    const { call } = setup({ ...data, lists });
    const res = await call('POST', '/lists/l1/share', 'alice');
    expect(res.status).toBe(200);
    expect((await json(res)).shareToken).toMatch(TOKEN);
  });

  it('shares a private list and answers it shared with a token, without its books', async () => {
    const { call } = setup();
    const res = await call('POST', '/lists/l1/share', 'alice');
    expect(res.status).toBe(200);
    expect(await res.json()).toStrictEqual({
      id: 'l1',
      ownerId: 'alice',
      name: 'Summer reads',
      bookIds: ['b1', 'b2'],
      createdAt: '2026-06-01T09:00:00.000Z',
      visibility: 'shared',
      shareToken: expect.stringMatching(TOKEN),
    });
  });

  it('does not draw the share token from the injected id generator', async () => {
    const { call } = setup();
    await share(call, 'l1', 'alice');
    const created = await json(await call('POST', '/lists', 'alice', { name: 'Next' }));
    expect(created.id).toBe('id1');
  });

  it("shows the shared state and the token in the owner's list views", async () => {
    const { call } = setup();
    const token = await share(call, 'l1', 'alice');
    const list = await json(await call('GET', '/lists/l1', 'alice'));
    const lists = await jsonArray(await call('GET', '/lists', 'alice'));
    expect(list).toMatchObject({ visibility: 'shared', shareToken: token });
    expect(lists).toEqual([expect.objectContaining({ id: 'l1', visibility: 'shared', shareToken: token })]);
  });

  it('keeps the same token when a shared list is shared again', async () => {
    const { call } = setup();
    const first = await share(call, 'l1', 'alice');
    const second = await share(call, 'l1', 'alice');
    expect(first).toMatch(TOKEN);
    expect(second).toBe(first);
  });

  it('gives two lists different tokens', async () => {
    const { call } = setup();
    const alices = await share(call, 'l1', 'alice');
    const bobs = await share(call, 'l2', 'bob');
    expect(alices).toMatch(TOKEN);
    expect(bobs).toMatch(TOKEN);
    expect(bobs).not.toBe(alices);
  });

  it('keeps the visibility and the token when a book is added to a shared list', async () => {
    const { call } = setup();
    const token = await share(call, 'l1', 'alice');
    const res = await call('POST', '/lists/l1/books', 'alice', { bookId: 'b3' });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      bookIds: ['b1', 'b2', 'b3'],
      visibility: 'shared',
      shareToken: token,
    });
  });
});

describe('stopping the sharing of a list', () => {
  it('answers 204 with an empty body and makes the list private without a token', async () => {
    const { call } = setup();
    await share(call, 'l1', 'alice');
    const res = await call('DELETE', '/lists/l1/share', 'alice');
    expect(res.status).toBe(204);
    expect(await res.text()).toBe('');
    const list = await json(await call('GET', '/lists/l1', 'alice'));
    expect(list.visibility).toBe('private');
    expect(list).not.toHaveProperty('shareToken');
  });

  it('answers 204 every time on a list that is already private', async () => {
    const { call } = setup();
    expect((await call('DELETE', '/lists/l1/share', 'alice')).status).toBe(204);
    expect((await call('DELETE', '/lists/l1/share', 'alice')).status).toBe(204);
    const list = await json(await call('GET', '/lists/l1', 'alice'));
    expect(list.visibility).toBe('private');
    expect(list).not.toHaveProperty('shareToken');
  });

  it('gives a new token when the list is shared again', async () => {
    const { call } = setup();
    const old = await share(call, 'l1', 'alice');
    await call('DELETE', '/lists/l1/share', 'alice');
    const renewed = await share(call, 'l1', 'alice');
    expect(old).toMatch(TOKEN);
    expect(renewed).toMatch(TOKEN);
    expect(renewed).not.toBe(old);
  });
});

describe('share route refusals', () => {
  it('answers 404 to another user sharing or unsharing a private list, and leaves it unchanged', async () => {
    const { call, store } = setup();
    const before = structuredClone(store.read().lists.find((l) => l.id === 'l1'));
    expect(await answer(await call('POST', '/lists/l1/share', 'bob'))).toEqual([404, NOT_FOUND]);
    expect(await answer(await call('DELETE', '/lists/l1/share', 'bob'))).toEqual([404, NOT_FOUND]);
    expect(store.read().lists.find((l) => l.id === 'l1')).toEqual(before);
  });

  it('answers 404 to another user unsharing a shared list, and keeps its token', async () => {
    const { call } = setup();
    const token = await share(call, 'l1', 'alice');
    expect(await answer(await call('DELETE', '/lists/l1/share', 'bob'))).toEqual([404, NOT_FOUND]);
    const list = await json(await call('GET', '/lists/l1', 'alice'));
    expect(list).toMatchObject({ visibility: 'shared', shareToken: token });
  });

  it('answers 404 to sharing or unsharing a missing list', async () => {
    const { call } = setup();
    expect(await answer(await call('POST', '/lists/nope/share', 'alice'))).toEqual([404, NOT_FOUND]);
    expect(await answer(await call('DELETE', '/lists/nope/share', 'alice'))).toEqual([404, NOT_FOUND]);
  });

  it('answers 401 on both share routes without a known user', async () => {
    const { call } = setup();
    expect(await answer(await call('POST', '/lists/l1/share'))).toEqual([401, UNAUTHENTICATED]);
    expect(await answer(await call('DELETE', '/lists/l1/share'))).toEqual([401, UNAUTHENTICATED]);
    expect(await answer(await call('POST', '/lists/l1/share', 'mallory'))).toEqual([401, UNAUTHENTICATED]);
    expect(await answer(await call('DELETE', '/lists/l1/share', 'mallory'))).toEqual([401, UNAUTHENTICATED]);
  });
});

describe('book order', () => {
  it('returns the books of a list in library order, not in the order they were added', async () => {
    const { call, store } = setup();
    await call('POST', '/lists/l2/books', 'bob', { bookId: 'b1' });
    expect(store.read().lists.find((l) => l.id === 'l2')?.bookIds).toEqual(['b3', 'b1']);
    const list = (await json(await call('GET', '/lists/l2', 'bob'))) as { books: { id: string }[] };
    expect(list.books.map((b) => b.id)).toEqual(['b1', 'b3']);
  });
});
