import { useState, type FormEvent } from 'react';
import type { Book, Client } from '../api';

export function AddBook({ api, onAdded }: { api: Client; onAdded: (book: Book) => void }) {
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!title.trim() || !author.trim()) {
      setError('A book needs a title and an author.');
      return;
    }
    try {
      const book = await api.addBook(title, author);
      setTitle('');
      setAuthor('');
      setError(null);
      onAdded(book);
    } catch {
      setError('Could not add the book.');
    }
  }

  return (
    <form className="add-book" onSubmit={submit} aria-label="New book">
      <h3>New book</h3>
      <label htmlFor="book-title">Title</label>
      <input id="book-title" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />
      <label htmlFor="book-author">Author</label>
      <input id="book-author" value={author} maxLength={120} onChange={(e) => setAuthor(e.target.value)} />
      {error && <p role="alert">{error}</p>}
      <button type="submit">Add to this list</button>
    </form>
  );
}
