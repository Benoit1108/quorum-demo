import { randomBytes, timingSafeEqual } from 'node:crypto';
import type { ReadingList } from './types.js';

/** 32 random bytes from the system's CSPRNG: 43 base64url characters. */
const newShareToken = (): string => randomBytes(32).toString('base64url');

/** The shape of every token `newShareToken` gives. */
const SHARE_TOKEN = /^[A-Za-z0-9_-]{43}$/;

/** The list shared; a list already shared keeps its token. */
export function shareList(list: ReadingList): ReadingList {
  if (list.visibility === 'shared' && list.shareToken) return list;
  return { ...list, visibility: 'shared', shareToken: newShareToken() };
}

/** The list private, without the `shareToken` key, so that the old link dies. */
export function unshareList(list: ReadingList): ReadingList {
  const next: ReadingList = { ...list, visibility: 'private' };
  delete next.shareToken;
  return next;
}

/**
 * The shared list whose token is `token`, if any. A malformed token matches nothing, before any
 * comparison. Otherwise the token is compared in constant time with every shared list's, without
 * stopping at a match, so that the timing of the answer tells nothing about the stored tokens.
 * A stored token of another byte length (hand-edited data) is never compared with it and never
 * matches; the candidate is compared with itself instead, to keep the same work per list.
 */
export function findSharedList(lists: readonly ReadingList[], token: string): ReadingList | undefined {
  if (!SHARE_TOKEN.test(token)) return undefined;
  const candidate = Buffer.from(token, 'utf8');
  let found: ReadingList | undefined;
  for (const list of lists) {
    if (list.visibility !== 'shared') continue;
    const stored = Buffer.from(typeof list.shareToken === 'string' ? list.shareToken : '', 'utf8');
    const sameLength = stored.length === candidate.length;
    const equal = timingSafeEqual(candidate, sameLength ? stored : candidate) && sameLength;
    if (equal && !found) found = list;
  }
  return found;
}
