export type User = { id: string; name: string };
export type Book = { id: string; title: string; author: string; addedBy: string };
export type ReadingList = { id: string; ownerId: string; name: string; bookIds: string[]; createdAt: string };
export type ListDetail = ReadingList & { books: Book[] };

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** A thin client of the API; `user` is sent as the demo bearer token. */
export function client(user: string | null, base = '/api') {
  async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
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
    return (res.status === 204 ? undefined : await res.json()) as T;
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
  };
}

export type Client = ReturnType<typeof client>;
