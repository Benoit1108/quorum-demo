import { vi } from 'vitest';
import type { Client } from '../src/api';

/** A client whose every call is a mock; override the ones a test needs. */
export function fakeClient(overrides: Partial<Client> = {}): Client {
  const none = () => vi.fn().mockResolvedValue([]);
  return {
    users: none(),
    books: none(),
    addBook: vi.fn(),
    lists: none(),
    createList: vi.fn(),
    list: vi.fn(),
    addToList: vi.fn(),
    removeFromList: vi.fn(),
    share: vi.fn(),
    unshare: vi.fn(),
    shared: vi.fn(),
    exportMarkdown: vi.fn(),
    ...overrides,
  } as Client;
}
