import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { Data, ReadingList, Visibility } from './types.js';

export const seed = (): Data => ({
  users: [
    { id: 'alice', name: 'Alice' },
    { id: 'bob', name: 'Bob' },
  ],
  books: [
    { id: 'b1', title: 'The Left Hand of Darkness', author: 'Ursula K. Le Guin', addedBy: 'alice' },
    { id: 'b2', title: 'Invisible Cities', author: 'Italo Calvino', addedBy: 'alice' },
    { id: 'b3', title: 'Piranesi', author: 'Susanna Clarke', addedBy: 'bob' },
  ],
  lists: [
    {
      id: 'l1',
      ownerId: 'alice',
      name: 'Summer reads',
      bookIds: ['b1', 'b2'],
      createdAt: '2026-06-01T09:00:00.000Z',
      visibility: 'private',
    },
    {
      id: 'l2',
      ownerId: 'bob',
      name: 'To read',
      bookIds: ['b3'],
      createdAt: '2026-06-02T09:00:00.000Z',
      visibility: 'private',
    },
  ],
});

/** Data as stored: lists written before they had a visibility lack it. */
export type StoredData = Omit<Data, 'lists'> & {
  lists: (Omit<ReadingList, 'visibility'> & { visibility?: Visibility })[];
};

/** Lists stored before they had a visibility are private. */
function normalize(data: StoredData): Data {
  return {
    ...data,
    lists: data.lists.map((list) => ({ ...list, visibility: list.visibility ?? 'private' })),
  };
}

/** Where the data lives: read once, written whole after every change. */
export interface Store {
  read(): Data;
  write(data: Data): void;
}

export function memoryStore(initial: StoredData = seed()): Store {
  let data = normalize(structuredClone(initial));
  return {
    read: () => data,
    write: (next) => {
      data = next;
    },
  };
}

export function fileStore(path: string): Store {
  if (!existsSync(path)) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, JSON.stringify(seed(), null, 2));
  }
  let data = normalize(JSON.parse(readFileSync(path, 'utf8')) as StoredData);
  return {
    read: () => data,
    write: (next) => {
      data = next;
      const tmp = `${path}.tmp`;
      writeFileSync(tmp, JSON.stringify(next, null, 2));
      renameSync(tmp, path);
    },
  };
}
