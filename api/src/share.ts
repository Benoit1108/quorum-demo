import { randomBytes } from 'node:crypto';
import type { ReadingList } from './types.js';

/** 32 random bytes from the system's CSPRNG: 43 base64url characters. */
const newShareToken = (): string => randomBytes(32).toString('base64url');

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
