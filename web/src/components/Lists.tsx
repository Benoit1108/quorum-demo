import { useEffect, useState, type FormEvent } from 'react';
import type { Client, ReadingList } from '../api';

type Props = { api: Client; selected: string | null; onSelect: (id: string) => void };

export function Lists({ api, selected, onSelect }: Props) {
  const [lists, setLists] = useState<ReadingList[]>([]);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.lists().then(setLists, () => setError('Could not load your lists.'));
  }, [api]);

  async function create(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) return;
    try {
      const list = await api.createList(name);
      setLists((current) => [...current, list]);
      setName('');
      onSelect(list.id);
    } catch {
      setError('Could not create the list.');
    }
  }

  return (
    <nav aria-label="My lists" className="lists">
      <h2>My lists</h2>
      {error && <p role="alert">{error}</p>}
      {lists.length === 0 && !error && <p className="hint">No list yet.</p>}
      <ul>
        {lists.map((l) => (
          <li key={l.id}>
            <button
              type="button"
              aria-current={l.id === selected ? 'true' : undefined}
              onClick={() => onSelect(l.id)}
            >
              {l.name} <span className="count">{l.bookIds.length}</span>
            </button>
          </li>
        ))}
      </ul>
      <form onSubmit={create}>
        <label htmlFor="new-list">New list</label>
        <input id="new-list" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
        <button type="submit">Create</button>
      </form>
    </nav>
  );
}
