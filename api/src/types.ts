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

/**
 * What may leave the owner's hands, in the share link's answer and in the Markdown export:
 * the list's name and the title and author of each book, nothing else.
 */
export type SharedList = { name: string; books: Pick<Book, 'title' | 'author'>[] };

export type Data = { users: User[]; books: Book[]; lists: ReadingList[] };
