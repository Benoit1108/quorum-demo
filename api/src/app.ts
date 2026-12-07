import { Hono } from 'hono';
import { randomUUID } from 'node:crypto';
import { requireUser, type AuthEnv } from './auth.js';
import { slugify, toMarkdown } from './markdown.js';
import { findSharedList, shareList, unshareList } from './share.js';
import type { Store } from './store.js';
import type { Book, ReadingList, SharedList } from './types.js';

/** The books of a list in library order, whatever order they were added in; unknown ids skipped. */
const booksOf = (list: ReadingList, library: Book[]): Book[] =>
  library.filter((b) => list.bookIds.includes(b.id));

/** What may leave the owner's hands: the list's name and each book's title and author, nothing else. */
const summaryOf = (list: ReadingList, library: Book[]): SharedList => ({
  name: list.name,
  books: booksOf(list, library).map((b) => ({ title: b.title, author: b.author })),
});

const text = (value: unknown, max: number): string | null => {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed.length <= max ? trimmed : null;
};

async function body(req: { json: () => Promise<unknown> }): Promise<Record<string, unknown>> {
  try {
    const parsed = await req.json();
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export function createApp(store: Store, newId: () => string = () => randomUUID()) {
  const app = new Hono<AuthEnv>().basePath('/api');

  app.get('/users', (c) => c.json(store.read().users));

  /** Public: anyone holding the link reads the list's name and books, whoever they are. */
  app.get('/shared/:token', (c) => {
    c.header('Cache-Control', 'no-store');
    const data = store.read();
    const list = findSharedList(data.lists, c.req.param('token'));
    if (!list) return c.json({ error: 'not found' }, 404);
    return c.json(summaryOf(list, data.books));
  });

  app.use('/books/*', requireUser(store));
  app.use('/books', requireUser(store));
  app.use('/lists/*', requireUser(store));
  app.use('/lists', requireUser(store));

  app.get('/books', (c) => c.json(store.read().books));

  app.post('/books', async (c) => {
    const input = await body(c.req);
    const title = text(input.title, 200);
    const author = text(input.author, 120);
    if (!title || !author) return c.json({ error: 'title and author are required' }, 400);
    const data = store.read();
    const book: Book = { id: newId(), title, author, addedBy: c.get('user').id };
    store.write({ ...data, books: [...data.books, book] });
    return c.json(book, 201);
  });

  app.get('/lists', (c) => {
    const me = c.get('user').id;
    return c.json(store.read().lists.filter((l) => l.ownerId === me));
  });

  app.post('/lists', async (c) => {
    const name = text((await body(c.req)).name, 80);
    if (!name) return c.json({ error: 'name is required' }, 400);
    const data = store.read();
    const list: ReadingList = {
      id: newId(),
      ownerId: c.get('user').id,
      name,
      bookIds: [],
      createdAt: new Date().toISOString(),
      visibility: 'private',
    };
    store.write({ ...data, lists: [...data.lists, list] });
    return c.json(list, 201);
  });

  /** The list when the caller owns it; another user's list answers 404, like a missing one. */
  const ownList = (id: string, userId: string) =>
    store.read().lists.find((l) => l.id === id && l.ownerId === userId);

  app.get('/lists/:id', (c) => {
    const list = ownList(c.req.param('id'), c.get('user').id);
    if (!list) return c.json({ error: 'not found' }, 404);
    return c.json({ ...list, books: booksOf(list, store.read().books) });
  });

  /** The owner's list as a Markdown file: name and the title and author of each book, nothing else. */
  app.get('/lists/:id/export.md', (c) => {
    c.header('Cache-Control', 'no-store');
    const list = ownList(c.req.param('id'), c.get('user').id);
    if (!list) return c.json({ error: 'not found' }, 404);
    return c.body(toMarkdown(summaryOf(list, store.read().books)), 200, {
      'Content-Type': 'text/markdown; charset=utf-8',
      'Content-Disposition': `attachment; filename="${slugify(list.name)}.md"`,
      'X-Content-Type-Options': 'nosniff',
    });
  });

  const saveList = (list: ReadingList) => {
    const data = store.read();
    store.write({ ...data, lists: data.lists.map((l) => (l.id === list.id ? list : l)) });
  };

  app.post('/lists/:id/books', async (c) => {
    const list = ownList(c.req.param('id'), c.get('user').id);
    if (!list) return c.json({ error: 'not found' }, 404);
    const bookId = text((await body(c.req)).bookId, 64);
    if (!bookId || !store.read().books.some((b) => b.id === bookId)) {
      return c.json({ error: 'unknown book' }, 400);
    }
    if (!list.bookIds.includes(bookId)) saveList({ ...list, bookIds: [...list.bookIds, bookId] });
    return c.json(ownList(list.id, list.ownerId));
  });

  app.delete('/lists/:id/books/:bookId', (c) => {
    const list = ownList(c.req.param('id'), c.get('user').id);
    if (!list) return c.json({ error: 'not found' }, 404);
    saveList({ ...list, bookIds: list.bookIds.filter((b) => b !== c.req.param('bookId')) });
    return c.body(null, 204);
  });

  app.post('/lists/:id/share', (c) => {
    const list = ownList(c.req.param('id'), c.get('user').id);
    if (!list) return c.json({ error: 'not found' }, 404);
    saveList(shareList(list));
    return c.json(ownList(list.id, list.ownerId));
  });

  app.delete('/lists/:id/share', (c) => {
    const list = ownList(c.req.param('id'), c.get('user').id);
    if (!list) return c.json({ error: 'not found' }, 404);
    saveList(unshareList(list));
    return c.body(null, 204);
  });

  return app;
}
