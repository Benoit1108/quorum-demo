import { useCallback, useEffect, useRef, useState } from 'react';
import type { Book, Client, ListDetail } from '../api';
import { AddBook } from './AddBook';
import { ShareControls } from './ShareControls';

const EXPORT_FAILED = 'Could not export this list. Try again.';

/**
 * Hands `blob` to the browser as a download named `filename`, through a link to an object URL. The URL
 * is revoked right after the click: the browser has resolved it by then.
 */
function saveFile(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  try {
    link.click();
  } finally {
    link.remove();
    URL.revokeObjectURL(url);
  }
}

export function ListView({ api, id }: { api: Client; id: string }) {
  const [list, setList] = useState<ListDetail | null>(null);
  const [library, setLibrary] = useState<Book[]>([]);
  const [error, setError] = useState<string | null>(null);
  // The export's own failure, apart from the list's load error: the list stays on screen beside it. Each
  // failure gets its own id, used as the alert's key, so a repeated failure is announced again.
  const [exportFailure, setExportFailure] = useState<number | null>(null);
  const exportFailures = useRef(0);
  // An export in flight: a second activation is ignored rather than downloading the file twice.
  const exporting = useRef(false);

  const load = useCallback(() => {
    api.list(id).then(setList, () => setError('This list does not exist or is not yours.'));
    api.books().then(setLibrary, () => setLibrary([]));
  }, [api, id]);

  useEffect(load, [load]);

  async function exportList() {
    if (exporting.current) return;
    exporting.current = true;
    setExportFailure(null);
    try {
      const { blob, filename } = await api.exportMarkdown(id);
      saveFile(blob, filename);
    } catch {
      exportFailures.current += 1;
      setExportFailure(exportFailures.current);
    } finally {
      exporting.current = false;
    }
  }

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
      <div className="export">
        <button type="button" onClick={exportList}>
          Export as Markdown
        </button>
        {exportFailure !== null && (
          <p key={exportFailure} role="alert">
            {EXPORT_FAILED}
          </p>
        )}
      </div>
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
