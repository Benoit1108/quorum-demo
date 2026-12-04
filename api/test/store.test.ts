import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { fileStore } from '../src/store.js';

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'quorum-demo-store-'));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

const token = 'A'.repeat(43);

describe('fileStore', () => {
  it('reads a stored list without a visibility as private and keeps a stored visibility', () => {
    const path = join(dir, 'db.json');
    const stored = {
      users: [{ id: 'alice', name: 'Alice' }],
      books: [],
      lists: [
        { id: 'l1', ownerId: 'alice', name: 'Old', bookIds: [], createdAt: '2026-06-01T09:00:00.000Z' },
        {
          id: 'l2',
          ownerId: 'alice',
          name: 'Already shared',
          bookIds: [],
          createdAt: '2026-06-02T09:00:00.000Z',
          visibility: 'shared',
          shareToken: token,
        },
      ],
    };
    writeFileSync(path, JSON.stringify(stored));

    const lists = fileStore(path).read().lists;

    expect(lists).toStrictEqual([
      {
        id: 'l1',
        ownerId: 'alice',
        name: 'Old',
        bookIds: [],
        createdAt: '2026-06-01T09:00:00.000Z',
        visibility: 'private',
      },
      {
        id: 'l2',
        ownerId: 'alice',
        name: 'Already shared',
        bookIds: [],
        createdAt: '2026-06-02T09:00:00.000Z',
        visibility: 'shared',
        shareToken: token,
      },
    ]);
  });

  it('seeds a new file whose lists are private', () => {
    const path = join(dir, 'nested', 'db.json');

    fileStore(path);

    const written = JSON.parse(readFileSync(path, 'utf8')) as { lists: Record<string, unknown>[] };
    expect(written.lists.map((l) => [l.id, l.visibility])).toEqual([
      ['l1', 'private'],
      ['l2', 'private'],
    ]);
  });
});
