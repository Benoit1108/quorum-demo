export type User = { id: string; name: string };

export type Book = { id: string; title: string; author: string; addedBy: string };

export type ReadingList = {
  id: string;
  ownerId: string;
  name: string;
  bookIds: string[];
  createdAt: string;
};

export type Data = { users: User[]; books: Book[]; lists: ReadingList[] };
