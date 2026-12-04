import { useCallback, useEffect, useState } from 'react';
import type { Book, Client, ListDetail } from '../api';
import { AddBook } from './AddBook';
import { ShareControls } from './ShareControls';

export function ListView({ api, id }: { api: Client; id: string }) {
  const [list, setList] = useState<ListDetail | null>(null);
  const [library, setLibrary] = useState<Book[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    api.list(id).then(setList, () => setError('This list does not exist or is not yours.'));
    api.books().then(setLibrary, () => setLibrary([]));
  }, [api, id]);

  useEffect(load, [load]);

  if (error) return <p role="alert">{error}</p>;
  if (!list) return <p>Loading…</p>;

  const others = library.filter((b) => !list.bookIds.includes(b.id));

  return (
    <section className="list" aria-labelledby="list-title">
      <h2 id="list-title">{list.name}</h2>
      <ShareControls
        api={api}
        id={id}
        shareToken={list.visibility === 'shared' ? list.shareToken : undefined}
        onChange={(sharing) => setList((current) => current && { ...current, ...sharing })}
      />
      {list.books.length === 0 ? (
        <p className="hint">This list is empty.</p>
      ) : (
        <ul className="books">
          {list.books.map((b) => (
            <li key={b.id}>
              <span>
                <cite>{b.title}</cite> · {b.author}
              </span>
              <button
                type="button"
                aria-label={`Remove ${b.title}`}
                onClick={() => api.removeFromList(id, b.id).then(load)}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      {others.length > 0 && (
        <div className="pick">
          <label htmlFor="pick-book">Add from the library</label>
          <select
            id="pick-book"
            value=""
            onChange={(e) => e.target.value && api.addToList(id, e.target.value).then(load)}
          >
            <option value="">Choose a book…</option>
            {others.map((b) => (
              <option key={b.id} value={b.id}>
                {b.title} · {b.author}
              </option>
            ))}
          </select>
        </div>
      )}
      <AddBook api={api} onAdded={(book) => api.addToList(id, book.id).then(load)} />
    </section>
  );
}
