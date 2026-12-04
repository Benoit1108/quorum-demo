import { createMiddleware } from 'hono/factory';
import type { Store } from './store.js';
import type { User } from './types.js';

export type AuthEnv = { Variables: { user: User } };

/**
 * Demo authentication: `Authorization: Bearer <user id>`. There are no passwords;
 * the point is to know who asks, so that ownership can be checked.
 */
export const requireUser = (store: Store) =>
  createMiddleware<AuthEnv>(async (c, next) => {
    const header = c.req.header('Authorization') ?? '';
    const id = header.startsWith('Bearer ') ? header.slice('Bearer '.length).trim() : '';
    const user = store.read().users.find((u) => u.id === id);
    if (!user) return c.json({ error: 'unauthenticated' }, 401);
    c.set('user', user);
    await next();
  });
