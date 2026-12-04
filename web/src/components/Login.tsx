import { useEffect, useState } from 'react';
import type { Client, User } from '../api';

export function Login({ api, onLogin }: { api: Client; onLogin: (user: User) => void }) {
  const [users, setUsers] = useState<User[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.users().then(setUsers, () => setError('The API does not answer. Is `npm run dev` running?'));
  }, [api]);

  return (
    <main className="login">
      <h1>Reading lists</h1>
      <p>Who are you?</p>
      {error && <p role="alert">{error}</p>}
      {!users && !error && <p>Loading…</p>}
      <ul className="users">
        {users?.map((u) => (
          <li key={u.id}>
            <button type="button" onClick={() => onLogin(u)}>
              {u.name}
            </button>
          </li>
        ))}
      </ul>
    </main>
  );
}
