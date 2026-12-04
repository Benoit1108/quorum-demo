import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { memoryStore } from '../src/store.js';

function setup() {
  let n = 0;
  const store = memoryStore();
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
    expect(await res.json()).toMatchObject({ id: 'id1', ownerId: 'bob', name: 'Holidays', bookIds: [] });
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
