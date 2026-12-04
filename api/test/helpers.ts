import { createApp } from '../src/app.js';
import { memoryStore, type StoredData } from '../src/store.js';

/** An app on an in-memory store, with predictable ids, and a way to call its API as a user. */
export function setup(initial?: StoredData) {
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

export type Call = ReturnType<typeof setup>['call'];
