export type User = { id: string; name: string };
export type Book = { id: string; title: string; author: string; addedBy: string };
export type Visibility = 'private' | 'shared';
export type ReadingList = {
  id: string;
  ownerId: string;
  name: string;
  bookIds: string[];
  createdAt: string;
  visibility: Visibility;
  /** Present only while the list is shared. */
  shareToken?: string;
};
export type ListDetail = ReadingList & { books: Book[] };
/** What anyone holding a share link reads: the list's name and each book's title and author. */
export type SharedList = { name: string; books: { title: string; author: string }[] };
/** The owner's Markdown export of a list: the file's bytes and the name the API gave it. */
export type MarkdownExport = { blob: Blob; filename: string };

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const EXPORT_FALLBACK_NAME = 'reading-list.md';

/**
 * The file name of a `Content-Disposition` header in its quoted form `filename="…"`, the one the API
 * sends; `reading-list.md` when the name is missing, empty or unquoted.
 */
function fileNameOf(disposition: string | null): string {
  const match = /(?:^|;)\s*filename\s*=\s*"([^"]*)"/i.exec(disposition ?? '');
  return match?.[1] || EXPORT_FALLBACK_NAME;
}

/** A thin client of the API; `user` is sent as the demo bearer token. */
export function client(user: string | null, base = '/api') {
  /** Sends the request and returns the answer, or throws an `ApiError` when it is not a success. */
  async function send(method: string, path: string, body?: unknown): Promise<Response> {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: {
        ...(user ? { Authorization: `Bearer ${user}` } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) {
      const payload = (await res.json().catch(() => ({}))) as { error?: string };
      throw new ApiError(res.status, payload.error ?? res.statusText);
    }
    return res;
  }
  async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await send(method, path, body);
    return (res.status === 204 ? undefined : await res.json()) as T;
  }
  /** The list as a Markdown file, named as the API's `Content-Disposition` says. */
  async function exportMarkdown(id: string): Promise<MarkdownExport> {
    const res = await send('GET', `/lists/${id}/export.md`);
    return { blob: await res.blob(), filename: fileNameOf(res.headers.get('Content-Disposition')) };
  }
  return {
    users: () => call<User[]>('GET', '/users'),
    books: () => call<Book[]>('GET', '/books'),
    addBook: (title: string, author: string) => call<Book>('POST', '/books', { title, author }),
    lists: () => call<ReadingList[]>('GET', '/lists'),
    createList: (name: string) => call<ReadingList>('POST', '/lists', { name }),
    list: (id: string) => call<ListDetail>('GET', `/lists/${id}`),
    addToList: (id: string, bookId: string) => call<ReadingList>('POST', `/lists/${id}/books`, { bookId }),
    removeFromList: (id: string, bookId: string) => call<void>('DELETE', `/lists/${id}/books/${bookId}`),
    share: (id: string) => call<ReadingList>('POST', `/lists/${id}/share`),
    unshare: (id: string) => call<void>('DELETE', `/lists/${id}/share`),
    /** Reads a shared list; the token comes from the URL, so it is encoded to stay one path segment. */
    shared: (token: string) => call<SharedList>('GET', `/shared/${encodeURIComponent(token)}`),
    exportMarkdown,
  };
}

export type Client = ReturnType<typeof client>;
