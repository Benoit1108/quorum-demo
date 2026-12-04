import { describe, expect, it } from 'vitest';
import { seed, type StoredData } from '../src/store.js';
import type { ReadingList } from '../src/types.js';
import { setup, type Call } from './helpers.js';

const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const NOT_FOUND = JSON.stringify({ error: 'not found' });

/** A well-formed token no list of the seed holds. */
const UNKNOWN = 'A'.repeat(43);

/** A well-formed token written by hand in the stored data. */
const HAND_TOKEN = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJ0123-_Q';

const SUMMER_READS = {
  name: 'Summer reads',
  books: [
    { title: 'The Left Hand of Darkness', author: 'Ursula K. Le Guin' },
    { title: 'Invisible Cities', author: 'Italo Calvino' },
  ],
};

/** Shares a list as its owner and returns the token the API answered with. */
async function share(call: Call, id: string, user: string): Promise<string> {
  const res = await call('POST', `/lists/${id}/share`, user);
  expect(res.status).toBe(200);
  const token = ((await res.json()) as { shareToken: string }).shareToken;
  expect(token).toMatch(TOKEN);
  return token;
}

/** Status, exact body text and Cache-Control of a response. */
const answer = async (res: Response) => [res.status, await res.text(), res.headers.get('Cache-Control')];

/** What every refusal of the public route answers (S6). */
const REFUSED = [404, NOT_FOUND, 'no-store'];

/** Every key of a JSON value, at any depth. */
function keysOf(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(keysOf);
  if (value && typeof value === 'object') {
    return Object.entries(value).flatMap(([key, inner]) => [key, ...keysOf(inner)]);
  }
  return [];
}

/** The token with the case of its first letter flipped. */
function flipFirstLetter(token: string): string {
  const index = token.search(/[A-Za-z]/);
  if (index < 0) throw new Error(`no letter in ${token}`);
  const letter = token.charAt(index);
  const flipped = letter === letter.toUpperCase() ? letter.toLowerCase() : letter.toUpperCase();
  return token.slice(0, index) + flipped + token.slice(index + 1);
}

/** The token with its 11th character replaced. */
const replaceOne = (token: string, char: string) => token.slice(0, 10) + char + token.slice(11);

/** The seed with hand-edited lists, as an edited `data/db.json` would load. */
function seedWithLists(lists: StoredData['lists']): StoredData {
  return { ...seed(), lists };
}

/** A list of the seed, as stored. */
function seedList(id: string): ReadingList {
  const list = seed().lists.find((l) => l.id === id);
  if (!list) throw new Error(`no list ${id} in the seed`);
  return list;
}

const l1 = seedList('l1');
const l2 = seedList('l2');

describe('reading a shared list through its link', () => {
  it('answers 200, no-store and exactly the name and the title and author of each book (S1)', async () => {
    const { call } = setup();
    const token = await share(call, 'l1', 'alice');
    const res = await call('GET', `/shared/${token}`);
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(await res.json()).toStrictEqual(SUMMER_READS);
  });

  it.each(['mallory', 'bob'])('ignores an Authorization header naming %s (S2)', async (user) => {
    const { call } = setup();
    const token = await share(call, 'l1', 'alice');
    const res = await call('GET', `/shared/${token}`, user);
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(await res.json()).toStrictEqual(SUMMER_READS);
  });

  it('leaks neither the token, the ids, the owner nor another list in the raw body (S3)', async () => {
    const { call } = setup();
    const token = await share(call, 'l1', 'alice');
    const res = await call('GET', `/shared/${token}`);
    expect(res.status).toBe(200);
    const raw = await res.text();
    for (const secret of [token, 'l1', 'alice', 'Alice', 'b1', 'b2', 'To read']) {
      expect(raw).not.toContain(secret);
    }
    expect([...new Set(keysOf(JSON.parse(raw)))].sort()).toEqual(['author', 'books', 'name', 'title']);
  });

  it('answers an empty list shared by its owner with no books (S4)', async () => {
    const { call } = setup();
    const created = await call('POST', '/lists', 'bob', { name: 'Holidays' });
    expect(created.status).toBe(201);
    const token = await share(call, 'id1', 'bob');
    const res = await call('GET', `/shared/${token}`);
    expect(res.status).toBe(200);
    expect(await res.json()).toStrictEqual({ name: 'Holidays', books: [] });
  });

  it("gives the books in library order, the owner view's order, not in the order they were added (S5)", async () => {
    const { call, store } = setup();
    await call('POST', '/lists/l2/books', 'bob', { bookId: 'b1' });
    expect(store.read().lists.find((l) => l.id === 'l2')?.bookIds).toEqual(['b3', 'b1']);
    const token = await share(call, 'l2', 'bob');
    const owner = (await (await call('GET', '/lists/l2', 'bob')).json()) as { books: { title: string }[] };
    const res = await call('GET', `/shared/${token}`);
    expect(res.status).toBe(200);
    expect(await res.json()).toStrictEqual({
      name: 'To read',
      books: [
        { title: 'The Left Hand of Darkness', author: 'Ursula K. Le Guin' },
        { title: 'Piranesi', author: 'Susanna Clarke' },
      ],
    });
    expect(owner.books.map((b) => b.title)).toEqual(['The Left Hand of Darkness', 'Piranesi']);
  });
});

describe('refusing a link that opens nothing', () => {
  it('answers 404 not found and no-store to a well-formed token when no list is shared (S6)', async () => {
    const { call } = setup();
    expect(await answer(await call('GET', `/shared/${UNKNOWN}`))).toEqual(REFUSED);
  });

  it('answers 404 not found and no-store to a well-formed token matching no shared list (S6)', async () => {
    const { call } = setup();
    const token = await share(call, 'l1', 'alice');
    expect(token).not.toBe(UNKNOWN);
    expect(await answer(await call('GET', `/shared/${UNKNOWN}`))).toEqual(REFUSED);
  });

  it('closes the link at once when the owner stops sharing (S7)', async () => {
    const { call } = setup();
    const token = await share(call, 'l1', 'alice');
    expect((await call('DELETE', '/lists/l1/share', 'alice')).status).toBe(204);
    expect(await answer(await call('GET', `/shared/${token}`))).toEqual(REFUSED);
  });

  it('keeps the old link closed and opens the new one when the list is shared again (S7)', async () => {
    const { call } = setup();
    const old = await share(call, 'l1', 'alice');
    await call('DELETE', '/lists/l1/share', 'alice');
    const renewed = await share(call, 'l1', 'alice');
    expect(renewed).not.toBe(old);
    expect(await answer(await call('GET', `/shared/${old}`))).toEqual(REFUSED);
    const res = await call('GET', `/shared/${renewed}`);
    expect(res.status).toBe(200);
    expect(await res.json()).toStrictEqual(SUMMER_READS);
  });

  const malformed: [string, (token: string) => string][] = [
    ['42 characters of the token', (t) => t.slice(0, 42)],
    ['42 letters', () => 'a'.repeat(42)],
    ['44 letters', () => 'a'.repeat(44)],
    ['the token with a character replaced by +', (t) => replaceOne(t, '+')],
    ['the token with a character replaced by .', (t) => replaceOne(t, '.')],
    ['the token with a character replaced by =', (t) => replaceOne(t, '=')],
    ["the token with one letter's case flipped", flipFirstLetter],
    ['the first 20 characters of the token', (t) => t.slice(0, 20)],
    ['the token followed by A', (t) => `${t}A`],
    ['a%2Fb', () => 'a%2Fb'],
  ];

  it.each(malformed)('answers %s exactly like an unknown token, never 500 (S8)', async (_, variant) => {
    const { call } = setup();
    const token = await share(call, 'l1', 'alice');
    const path = `/shared/${variant(token)}`;
    expect(await answer(await call('GET', path))).toEqual(REFUSED);
  });

  it('keeps the link open when another user or nobody tries to stop the sharing (S9)', async () => {
    const { call } = setup();
    const token = await share(call, 'l1', 'alice');
    expect((await call('DELETE', '/lists/l1/share', 'bob')).status).toBe(404);
    expect((await call('DELETE', '/lists/l1/share')).status).toBe(401);
    const res = await call('GET', `/shared/${token}`);
    expect(res.status).toBe(200);
    expect(await res.json()).toStrictEqual(SUMMER_READS);
  });
});

describe('the token stays out of answers to anyone but its owner (S10)', () => {
  const requests: [string, string, string | undefined, number][] = [
    ["Bob's GET /lists", '/lists', 'bob', 200],
    ["Bob's GET /lists/l1", '/lists/l1', 'bob', 404],
    ['GET /books', '/books', 'bob', 200],
    ['GET /users', '/users', undefined, 200],
  ];

  it.each(requests)('leaves the token out of %s', async (_, path, user, status) => {
    const { call } = setup();
    const token = await share(call, 'l1', 'alice');
    const res = await call('GET', path, user);
    expect(res.status).toBe(status);
    expect(await res.text()).not.toContain(token);
  });

  it("answers Hono's text 404 without the token to an anonymous GET /shared/", async () => {
    const { call } = setup();
    const token = await share(call, 'l1', 'alice');
    const res = await call('GET', '/shared/');
    expect(res.status).toBe(404);
    const raw = await res.text();
    expect(raw).toBe('404 Not Found');
    expect(raw).not.toContain(token);
  });
});

describe('hand-edited lists (S11)', () => {
  it('opens a hand-edited shared list holding a well-formed token (control of S11)', async () => {
    const { call } = setup(seedWithLists([{ ...l1, visibility: 'shared', shareToken: HAND_TOKEN }, l2]));
    const res = await call('GET', `/shared/${HAND_TOKEN}`);
    expect(res.status).toBe(200);
    expect(await res.json()).toStrictEqual(SUMMER_READS);
  });

  it('never opens a private list holding a well-formed token', async () => {
    expect(HAND_TOKEN).toMatch(TOKEN);
    const { call } = setup(seedWithLists([{ ...l1, visibility: 'private', shareToken: HAND_TOKEN }, l2]));
    expect(await answer(await call('GET', `/shared/${HAND_TOKEN}`))).toEqual(REFUSED);
  });

  const broken: [string, StoredData['lists'][number]][] = [
    ['the stored token "short"', { ...l2, visibility: 'shared', shareToken: 'short' }],
    ['no stored token', { ...l2, visibility: 'shared' }],
    ['a stored token of 43 two-byte characters', { ...l2, visibility: 'shared', shareToken: 'é'.repeat(43) }],
  ];

  it.each(broken)('still opens l1 next to a shared list with %s', async (_, other) => {
    const { call } = setup(seedWithLists([other, { ...l1, visibility: 'shared', shareToken: HAND_TOKEN }]));
    const res = await call('GET', `/shared/${HAND_TOKEN}`);
    expect(res.status).toBe(200);
    expect(await res.json()).toStrictEqual(SUMMER_READS);
  });

  it.each(broken)('refuses any other well-formed token next to a shared list with %s', async (_, other) => {
    const { call } = setup(seedWithLists([other, { ...l1, visibility: 'shared', shareToken: HAND_TOKEN }]));
    expect(await answer(await call('GET', `/shared/${UNKNOWN}`))).toEqual(REFUSED);
  });

  it('refuses the stored malformed token itself', async () => {
    const { call } = setup(
      seedWithLists([
        { ...l2, visibility: 'shared', shareToken: 'short' },
        { ...l1, visibility: 'shared', shareToken: HAND_TOKEN },
      ]),
    );
    expect(await answer(await call('GET', '/shared/short'))).toEqual(REFUSED);
  });
});
