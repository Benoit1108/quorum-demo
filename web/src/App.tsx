import { useMemo, useState } from 'react';
import { client, type User } from './api';
import { Login } from './components/Login';
import { Lists } from './components/Lists';
import { ListView } from './components/ListView';

export function App() {
  const [user, setUser] = useState<User | null>(null);
  const [listId, setListId] = useState<string | null>(null);
  const api = useMemo(() => client(user?.id ?? null), [user]);

  if (!user) return <Login api={api} onLogin={setUser} />;

  return (
    <div className="app">
      <header className="bar">
        <h1>Reading lists</h1>
        <span>
          Signed in as <strong>{user.name}</strong>{' '}
          <button
            type="button"
            className="link"
            onClick={() => {
              setUser(null);
              setListId(null);
            }}
          >
            Sign out
          </button>
        </span>
      </header>
      <main className="columns">
        <Lists api={api} selected={listId} onSelect={setListId} />
        {listId ? <ListView key={listId} api={api} id={listId} /> : <p className="hint">Pick a list.</p>}
      </main>
    </div>
  );
}
