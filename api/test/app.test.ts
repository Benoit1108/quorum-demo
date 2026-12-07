import { describe, expect, it } from 'vitest';
import { seed, type StoredData } from '../src/store.js';
import { setup, type Call } from './helpers.js';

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

/** The export of the seed's l1, as Alice owns it (E1). The separator is an em dash (U+2014). */
const SUMMER_READS_MD =
  '# Summer reads\n\n' +
  '- *The Left Hand of Darkness* — Ursula K. Le Guin\n' +
  '- *Invisible Cities* — Italo Calvino\n';

const exportOf = (call: Call, id: string, user?: string) => call('GET', `/lists/${id}/export.md`, user);

/** The exact bytes of a response body. */
const bytes = async (res: Response) => new Uint8Array(await res.arrayBuffer());

/** A string as UTF-8 bytes. */
const utf8 = (value: string) => new TextEncoder().encode(value);

describe('exporting a list as Markdown', () => {
  it('answers the owner 200 with the list as Markdown, as an attachment that is not cached or sniffed (E1)', async () => {
    const { call } = setup();

    const res = await exportOf(call, 'l1', 'alice');

    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('text/markdown; charset=utf-8');
    expect(res.headers.get('Content-Disposition')).toBe('attachment; filename="summer-reads.md"');
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(await bytes(res)).toEqual(utf8(SUMMER_READS_MD));
  });

  it("answers 404 to another user's list and to a missing list (E2)", async () => {
    const { call } = setup();

    expect(await answer(await exportOf(call, 'l1', 'bob'))).toEqual([404, NOT_FOUND]);
    expect(await answer(await exportOf(call, 'nope', 'alice'))).toEqual([404, NOT_FOUND]);
  });

  it('answers 401 without a known user (E2)', async () => {
    const { call } = setup();

    expect(await answer(await exportOf(call, 'l1'))).toEqual([401, UNAUTHENTICATED]);
    expect(await answer(await exportOf(call, 'l1', 'mallory'))).toEqual([401, UNAUTHENTICATED]);
  });

  it('says an empty list has no books yet, in a file named after it (E3)', async () => {
    const { call } = setup();
    const created = await call('POST', '/lists', 'bob', { name: 'Holidays' });
    expect(created.status).toBe(201);

    const res = await exportOf(call, 'id1', 'bob');

    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Disposition')).toBe('attachment; filename="holidays.md"');
    expect(await bytes(res)).toEqual(utf8('# Holidays\n\nThis list has no books yet.\n'));
  });

  it('writes the books in library order, as the list shows them, not in the order they were added (E4)', async () => {
    const { call, store } = setup();
    await call('POST', '/lists/l2/books', 'bob', { bookId: 'b1' });
    expect(store.read().lists.find((l) => l.id === 'l2')?.bookIds).toEqual(['b3', 'b1']);
    const shown = (await json(await call('GET', '/lists/l2', 'bob'))) as { books: { title: string }[] };
    expect(shown.books.map((b) => b.title)).toEqual(['The Left Hand of Darkness', 'Piranesi']);

    const res = await exportOf(call, 'l2', 'bob');

    expect(await res.text()).toBe(
      '# To read\n\n' +
        '- *The Left Hand of Darkness* — Ursula K. Le Guin\n' +
        '- *Piranesi* — Susanna Clarke\n',
    );
  });

  it('exports a shared list exactly as a private one, without its token, ids or owner (E5)', async () => {
    const { call } = setup();
    const token = await share(call, 'l1', 'alice');
    expect(token).toMatch(TOKEN);

    const res = await exportOf(call, 'l1', 'alice');
    const body = new TextDecoder().decode(await bytes(res));

    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Disposition')).toBe('attachment; filename="summer-reads.md"');
    expect(body).toBe(SUMMER_READS_MD);
    for (const leak of [token as string, 'l1', 'alice', 'b1', 'addedBy', 'createdAt']) {
      expect(body).not.toContain(leak);
    }
  });

  it('keeps a quote and a line break of the name out of the header, and the heading on one line (E6)', async () => {
    const { call } = setup();
    const created = await call('POST', '/lists', 'alice', { name: 'a"b\r\nc' });
    expect(created.status).toBe(201);

    const res = await exportOf(call, 'id1', 'alice');

    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Disposition')).toBe('attachment; filename="a-b-c.md"');
    expect(await res.text()).toBe('# a"b c\n\nThis list has no books yet.\n');
  });

  it('names the file "reading-list.md" when the name leaves no slug, and keeps the name in UTF-8 (E8)', async () => {
    const { call } = setup();
    const created = await call('POST', '/lists', 'alice', { name: '読む本' });
    expect(created.status).toBe(201);

    const res = await exportOf(call, 'id1', 'alice');

    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Disposition')).toBe('attachment; filename="reading-list.md"');
    expect(await bytes(res)).toEqual(utf8('# 読む本\n\nThis list has no books yet.\n'));
  });
});
