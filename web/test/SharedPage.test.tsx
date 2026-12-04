// @vitest-environment jsdom
import { render, screen, waitFor, waitForElementToBeRemoved, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, type Client } from '../src/api';
import { SharedPage } from '../src/components/SharedPage';
import { fakeClient } from './fake';

const DEAD = 'This link does not work any more.';
const FRAME = 'Shared reading list';

const summer = {
  name: 'Summer reads',
  books: [
    { title: 'The Left Hand of Darkness', author: 'Ursula K. Le Guin' },
    { title: 'Invisible Cities', author: 'Italo Calvino' },
  ],
};

/** A promise the test settles by hand, to hold the page in its loading state. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function apiWith(shared: Client['shared']) {
  return fakeClient({ shared });
}

function pending() {
  return vi.fn(() => new Promise<never>(() => {}));
}

/** The text of a node with its whitespace runs collapsed. */
function text(node: Element) {
  return (node.textContent ?? '').replace(/\s+/g, ' ').trim();
}

beforeEach(() => {
  // Leftovers of an earlier test (an imperative title or meta) must not make a state pass.
  document.head.querySelectorAll('title, meta').forEach((node) => node.remove());
});

describe('SharedPage, loaded', () => {
  it('shows the list name as the only h1, its books in API order and no button (S1)', async () => {
    const api = apiWith(vi.fn().mockResolvedValue(summer));
    render(<SharedPage api={api} token="tok123" />);

    expect(await screen.findByRole('heading', { level: 1, name: 'Summer reads' })).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getAllByRole('list')).toHaveLength(1);
    const items = within(screen.getByRole('list')).getAllByRole('listitem');
    expect(items.map(text)).toEqual([
      'The Left Hand of Darkness · Ursula K. Le Guin',
      'Invisible Cities · Italo Calvino',
    ]);
    expect(items.map((item) => item.querySelector('cite')?.textContent)).toEqual([
      'The Left Hand of Darkness',
      'Invisible Cities',
    ]);
    expect(screen.queryAllByRole('button')).toHaveLength(0);
    expect(api.shared).toHaveBeenCalledWith('tok123');
  });

  it('names the tab after the list (S1)', async () => {
    render(<SharedPage api={apiWith(vi.fn().mockResolvedValue(summer))} token="tok123" />);

    await screen.findByRole('heading', { level: 1, name: 'Summer reads' });

    await waitFor(() => expect(document.title).toBe('Summer reads'));
  });

  it('says an empty list has no books yet, without a list (S2)', async () => {
    render(<SharedPage api={apiWith(vi.fn().mockResolvedValue({ ...summer, books: [] }))} token="tok123" />);

    expect(await screen.findByRole('heading', { level: 1, name: 'Summer reads' })).toBeInTheDocument();
    expect(screen.getByText('This list has no books yet.')).toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });

  it('shows none of the extra fields the answer carries (S8)', async () => {
    const answer = {
      name: 'Summer reads',
      ownerId: 'alice',
      shareToken: 'tok123',
      books: [
        { title: 'The Left Hand of Darkness', author: 'Ursula K. Le Guin', addedBy: 'bob' },
        { title: 'Invisible Cities', author: 'Italo Calvino' },
      ],
    };
    render(<SharedPage api={apiWith(vi.fn().mockResolvedValue(answer))} token="tok123" />);

    await screen.findByRole('heading', { level: 1, name: 'Summer reads' });
    expect(screen.getAllByRole('listitem')).toHaveLength(2);

    const page = document.documentElement.innerHTML;
    expect(page).not.toContain('alice');
    expect(page).not.toContain('tok123');
    expect(page).not.toContain('bob');
  });
});

describe('SharedPage, loading', () => {
  it('shows the frame h1 and "Loading…" while the answer is pending (S3)', async () => {
    render(<SharedPage api={apiWith(pending())} token="tok123" />);

    expect(screen.getAllByRole('heading', { level: 1 }).map(text)).toEqual([FRAME]);
    expect(screen.getByText('Loading…')).toBeInTheDocument();
    await waitFor(() => expect(document.title).toBe(FRAME));
  });
});

describe('SharedPage, dead link', () => {
  it('shows only the dead-link h1 when the API answers 404 (S4)', async () => {
    const { container } = render(
      <SharedPage api={apiWith(vi.fn().mockRejectedValue(new ApiError(404, 'not found')))} token="tok123" />,
    );

    expect(await screen.findByRole('heading', { level: 1, name: DEAD })).toBeInTheDocument();
    expect(text(container)).toBe(DEAD);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
    await waitFor(() => expect(document.title).toBe(DEAD));
  });

  it('shows only the dead-link h1 without calling the API when there is no token (S4)', async () => {
    const api = apiWith(vi.fn().mockResolvedValue(summer));
    const { container } = render(<SharedPage api={api} token={null} />);

    expect(await screen.findByRole('heading', { level: 1, name: DEAD })).toBeInTheDocument();
    expect(text(container)).toBe(DEAD);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
    expect(api.shared).not.toHaveBeenCalled();
    await waitFor(() => expect(document.title).toBe(DEAD));
  });
});

describe('SharedPage, load error', () => {
  it.each([
    ['a server error', () => vi.fn().mockRejectedValue(new ApiError(500, 'boom'))],
    ['a network failure', () => vi.fn().mockRejectedValue(new TypeError('Failed to fetch'))],
    ['a malformed 2xx answer without books', () => vi.fn().mockResolvedValue({ name: 'x' })],
  ])('on %s, shows the frame h1, an alert and a "Try again" button outside it (S5)', async (_, shared) => {
    render(<SharedPage api={apiWith(shared())} token="tok123" />);

    const alert = await screen.findByRole('alert');
    expect(text(alert)).toBe('Could not load this list.');
    expect(screen.getAllByRole('heading', { level: 1 }).map(text)).toEqual([FRAME]);
    const retry = screen.getByRole('button', { name: 'Try again' });
    expect(alert).not.toContainElement(retry);
  });

  it('loads again from the keyboard and moves focus to the list name (S6)', async () => {
    const second = deferred<typeof summer>();
    const shared = vi
      .fn()
      .mockRejectedValueOnce(new ApiError(500, 'boom'))
      .mockReturnValueOnce(second.promise);
    const user = userEvent.setup();
    render(<SharedPage api={apiWith(shared)} token="tok123" />);
    const retry = await screen.findByRole('button', { name: 'Try again' });

    await user.tab();
    expect(retry).toHaveFocus();
    await user.keyboard('{Enter}');

    expect(await screen.findByText('Loading…')).toBeInTheDocument();
    expect(shared.mock.calls).toEqual([['tok123'], ['tok123']]);
    second.resolve(summer);
    const title = await screen.findByRole('heading', { level: 1, name: 'Summer reads' });
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(title).toHaveAttribute('tabindex', '-1');
    await waitFor(() => expect(title).toHaveFocus());
  });

  it('keeps focus on "Try again" when the new attempt fails too (S7)', async () => {
    const second = deferred<typeof summer>();
    const shared = vi
      .fn()
      .mockRejectedValueOnce(new ApiError(500, 'boom'))
      .mockReturnValueOnce(second.promise);
    const user = userEvent.setup();
    render(<SharedPage api={apiWith(shared)} token="tok123" />);

    await user.click(await screen.findByRole('button', { name: 'Try again' }));
    const loading = await screen.findByText('Loading…');
    second.reject(new TypeError('Failed to fetch'));
    await waitForElementToBeRemoved(loading);

    expect(screen.getByRole('alert')).toHaveTextContent(/^Could not load this list\.$/);
    expect(shared).toHaveBeenCalledTimes(2);
    const retry = screen.getByRole('button', { name: 'Try again' });
    await waitFor(() => expect(retry).toHaveFocus());
  });
});

describe('SharedPage, metadata', () => {
  const states: [string, () => Client['shared'], string | null, () => Promise<unknown>][] = [
    ['loading', pending, 'tok123', () => screen.findByText('Loading…')],
    [
      'loaded',
      () => vi.fn().mockResolvedValue(summer),
      'tok123',
      () => screen.findByRole('heading', { level: 1, name: 'Summer reads' }),
    ],
    [
      'dead link (404)',
      () => vi.fn().mockRejectedValue(new ApiError(404, 'not found')),
      'tok123',
      () => screen.findByRole('heading', { level: 1, name: DEAD }),
    ],
    ['dead link (no token)', pending, null, () => screen.findByRole('heading', { level: 1, name: DEAD })],
    [
      'error',
      () => vi.fn().mockRejectedValue(new ApiError(500, 'boom')),
      'tok123',
      () => screen.findByRole('alert'),
    ],
  ];

  it.each(states)(
    'asks robots not to index and browsers not to send a referrer, %s state (S9)',
    async (_, shared, token, settled) => {
      render(<SharedPage api={apiWith(shared())} token={token} />);

      await settled();

      await waitFor(() => {
        expect(document.head.querySelector('meta[name="robots"][content="noindex"]')).not.toBeNull();
        expect(document.head.querySelector('meta[name="referrer"][content="no-referrer"]')).not.toBeNull();
      });
    },
  );
});
