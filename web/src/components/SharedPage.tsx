import { useEffect, useRef, useState } from 'react';
import { ApiError, type Client, type SharedList } from '../api';

const FRAME = 'Shared reading list';
const DEAD = 'This link does not work any more.';

type PageState =
  { kind: 'loading' } | { kind: 'loaded'; list: SharedList } | { kind: 'dead' } | { kind: 'failed' };

/** Keeps only the fields the page shows, whatever else the answer carries. */
function pick(answer: SharedList): SharedList {
  return { name: answer.name, books: answer.books.map(({ title, author }) => ({ title, author })) };
}

/** The public page of a shared list, read anonymously through its link; `token` null is a dead link. */
export function SharedPage({ api, token }: { api: Client; token: string | null }) {
  const [state, setState] = useState<PageState>(token ? { kind: 'loading' } : { kind: 'dead' });
  const [attempt, setAttempt] = useState(0);
  const retried = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const retry = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!token) return;
    let current = true;
    // `pick` runs before the handlers, so a malformed answer lands in the error state too.
    api
      .shared(token)
      .then(pick)
      .then(
        (list) => {
          if (current) setState({ kind: 'loaded', list });
        },
        (error: unknown) => {
          if (!current) return;
          setState(error instanceof ApiError && error.status === 404 ? { kind: 'dead' } : { kind: 'failed' });
        },
      );
    return () => {
      current = false;
    };
  }, [api, token, attempt]);

  // After "Try again", focus goes to what replaced the button: the new h1, or the button again.
  useEffect(() => {
    if (!retried.current) return;
    if (state.kind === 'failed') retry.current?.focus();
    else if (state.kind !== 'loading') heading.current?.focus();
  }, [state]);

  const title = state.kind === 'loaded' ? state.list.name : state.kind === 'dead' ? DEAD : FRAME;

  return (
    <main className="shared">
      <title>{title}</title>
      <meta name="robots" content="noindex" />
      <meta name="referrer" content="no-referrer" />
      <h1 ref={heading} tabIndex={-1}>
        {title}
      </h1>
      {state.kind === 'loading' && <p>Loading…</p>}
      {state.kind === 'failed' && (
        <>
          <p role="alert">Could not load this list.</p>
          <button
            ref={retry}
            type="button"
            onClick={() => {
              retried.current = true;
              setState({ kind: 'loading' });
              setAttempt((n) => n + 1);
            }}
          >
            Try again
          </button>
        </>
      )}
      {state.kind === 'loaded' &&
        (state.list.books.length === 0 ? (
          <p className="hint">This list has no books yet.</p>
        ) : (
          <ul className="books">
            {state.list.books.map((book, index) => (
              <li key={index}>
                <span>
                  <cite>{book.title}</cite> · {book.author}
                </span>
              </li>
            ))}
          </ul>
        ))}
    </main>
  );
}
