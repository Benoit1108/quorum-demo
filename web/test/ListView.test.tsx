// @vitest-environment jsdom
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, type Book, type ListDetail } from '../src/api';
import { ListView } from '../src/components/ListView';
import { fakeClient } from './fake';

const COPY_FAILED = 'Could not copy the link. It is selected: copy it by hand.';
const STOPPED = 'Sharing stopped. The old link no longer works.';

const books: Book[] = [
  { id: 'b1', title: 'The Left Hand of Darkness', author: 'Ursula K. Le Guin', addedBy: 'alice' },
  { id: 'b2', title: 'Invisible Cities', author: 'Italo Calvino', addedBy: 'alice' },
];
const privateDetail: ListDetail = {
  id: 'l1',
  ownerId: 'alice',
  name: 'Summer reads',
  bookIds: ['b1', 'b2'],
  createdAt: '',
  visibility: 'private',
  books,
};
const sharedDetail: ListDetail = { ...privateDetail, visibility: 'shared', shareToken: 'tok123' };

type Settled = 'ok' | 'fail';
type Outcome = Settled | Promise<Settled>;

/** An outcome the test settles by hand, to hold a call pending. */
function held() {
  let settle!: (outcome: Settled) => void;
  const outcome = new Promise<Settled>((resolve) => {
    settle = resolve;
  });
  return { outcome, settle };
}

/**
 * A list view over a fake server: `GET` returns the list as the last successful share or unshare left
 * it, so the test holds whether the view uses the answer of `share` or loads the list again. Each call
 * of `share` / `unshare` takes the next outcome of its queue ('ok' once the queue is empty); a promise
 * keeps the call pending until the test settles it.
 */
function renderView(detail: ListDetail, outcomes: { share?: Outcome[]; unshare?: Outcome[] } = {}) {
  const shareQueue = [...(outcomes.share ?? [])];
  const unshareQueue = [...(outcomes.unshare ?? [])];
  let current = detail;
  const api = fakeClient({
    list: vi.fn(async () => current),
    share: vi.fn(async () => {
      if ((await shareQueue.shift()) === 'fail') throw new ApiError(500, 'boom');
      current = { ...current, visibility: 'shared', shareToken: 'tok123' };
      const { id, ownerId, name, bookIds, createdAt, visibility, shareToken } = current;
      return { id, ownerId, name, bookIds, createdAt, visibility, shareToken };
    }),
    unshare: vi.fn(async () => {
      if ((await unshareQueue.shift()) === 'fail') throw new ApiError(500, 'boom');
      const next: ListDetail = { ...current, visibility: 'private' };
      delete next.shareToken;
      current = next;
    }),
  });
  render(<ListView api={api} id="l1" />);
  return api;
}

function link() {
  return `${window.location.origin}/shared/tok123`;
}

function linkField() {
  return screen.getByRole<HTMLInputElement>('textbox', { name: 'Share link' });
}

/** A clipboard that remembers what it was given; installed after `userEvent.setup()`, which stubs its own. */
function workingClipboard() {
  let copied = '';
  const clipboard = {
    writeText: vi.fn(async (value: string) => {
      copied = value;
    }),
    readText: vi.fn(async () => copied),
  };
  Object.defineProperty(navigator, 'clipboard', { value: clipboard, configurable: true });
  return () => copied;
}

/** Presses Tab until `target` has focus (at most 20 times): the keyboard is the only input. */
async function tabTo(user: UserEvent, target: HTMLElement) {
  for (let i = 0; i < 20 && document.activeElement !== target; i++) await user.tab();
  expect(target).toHaveFocus();
}

let clipboardDescriptor: PropertyDescriptor | undefined;

beforeEach(() => {
  clipboardDescriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
});

afterEach(() => {
  if (clipboardDescriptor) Object.defineProperty(navigator, 'clipboard', clipboardDescriptor);
  else Reflect.deleteProperty(navigator, 'clipboard');
  vi.restoreAllMocks();
});

describe('ListView, a private list', () => {
  it('offers "Share" under the list title, no link yet, and an empty status region (O1)', async () => {
    renderView(privateDetail);

    const title = await screen.findByRole('heading', { level: 2, name: 'Summer reads' });
    const share = screen.getByRole('button', { name: 'Share' });
    expect(title.compareDocumentPosition(share) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(
      share.compareDocumentPosition(screen.getByRole('list')) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.queryByRole('textbox', { name: 'Share link' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Copy link' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Stop sharing' })).not.toBeInTheDocument();
    expect(screen.getByRole('status').textContent).toBe('');
  });

  it('shares the list and shows its read-only link, focused (O2)', async () => {
    const api = renderView(privateDetail);
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Share' }));

    const field = await screen.findByRole('textbox', { name: 'Share link' });
    expect(api.share).toHaveBeenCalledTimes(1);
    expect(api.share).toHaveBeenCalledWith('l1');
    expect(field).toHaveValue(link());
    expect(field).toHaveAttribute('readonly');
    expect(screen.getByRole('button', { name: 'Copy link' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Stop sharing' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Share' })).not.toBeInTheDocument();
    await waitFor(() => expect(field).toHaveFocus());
    expect(screen.getByRole('status').textContent).toBe('');
  });

  it('clears the status region when the list is shared again after a stop (O2)', async () => {
    renderView(sharedDetail);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Stop sharing' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(STOPPED));

    await user.click(screen.getByRole('button', { name: 'Share' }));

    await screen.findByRole('textbox', { name: 'Share link' });
    expect(screen.getByRole('status').textContent).toBe('');
  });

  it('says why sharing failed and keeps "Share" (O7)', async () => {
    renderView(privateDetail, { share: ['fail'] });
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Share' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/^Could not share the list\.$/);
    expect(screen.getByRole('button', { name: 'Share' })).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Share link' })).not.toBeInTheDocument();
  });

  it('removes the sharing alert once sharing succeeds (O7)', async () => {
    renderView(privateDetail, { share: ['fail', 'ok'] });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Share' }));
    await screen.findByRole('alert');

    await user.click(screen.getByRole('button', { name: 'Share' }));

    await screen.findByRole('textbox', { name: 'Share link' });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shares, copies and stops sharing with the keyboard only (O8)', async () => {
    const api = renderView(privateDetail);
    const user = userEvent.setup();
    const clipboard = workingClipboard();

    await tabTo(user, await screen.findByRole('button', { name: 'Share' }));
    await user.keyboard('{Enter}');
    const field = await screen.findByRole('textbox', { name: 'Share link' });
    await waitFor(() => expect(field).toHaveFocus());
    expect(api.share).toHaveBeenCalledWith('l1');

    await tabTo(user, screen.getByRole('button', { name: 'Copy link' }));
    await user.keyboard(' ');
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Link copied.'));
    expect(clipboard()).toBe(link());

    await tabTo(user, screen.getByRole('button', { name: 'Stop sharing' }));
    await user.keyboard('{Enter}');
    const share = await screen.findByRole('button', { name: 'Share' });
    expect(api.unshare).toHaveBeenCalledWith('l1');
    await waitFor(() => expect(share).toHaveFocus());
    expect(screen.getByRole('status')).toHaveTextContent(STOPPED);
  });
});

describe('ListView, a shared list', () => {
  it('shows the link at once without sharing again (O3)', async () => {
    const api = renderView(sharedDetail);

    expect(await screen.findByRole('textbox', { name: 'Share link' })).toHaveValue(link());
    expect(screen.getByRole('button', { name: 'Copy link' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Stop sharing' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Share' })).not.toBeInTheDocument();
    expect(api.share).not.toHaveBeenCalled();
  });

  it('copies exactly the link and says so (O4)', async () => {
    renderView(sharedDetail);
    const user = userEvent.setup();
    const clipboard = workingClipboard();

    await user.click(await screen.findByRole('button', { name: 'Copy link' }));

    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/^Link copied\.$/));
    expect(clipboard()).toBe(linkField().value);
    expect(clipboard()).toBe(link());
  });

  it.each([
    ['there is no clipboard', undefined],
    [
      'the clipboard refuses',
      { writeText: () => Promise.reject(new DOMException('denied', 'NotAllowedError')) },
    ],
  ])('selects the link for a copy by hand when %s (O5)', async (_, clipboard) => {
    renderView(sharedDetail);
    const user = userEvent.setup();
    Object.defineProperty(navigator, 'clipboard', { value: clipboard, configurable: true });

    await user.click(await screen.findByRole('button', { name: 'Copy link' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(COPY_FAILED);
    const field = linkField();
    await waitFor(() => expect(field).toHaveFocus());
    expect([field.selectionStart, field.selectionEnd]).toEqual([0, link().length]);
    expect(screen.getByRole('status')).not.toHaveTextContent('Link copied.');
  });

  it('stops sharing without confirmation and hands focus back to "Share" (O6)', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const api = renderView(sharedDetail);
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Stop sharing' }));

    const share = await screen.findByRole('button', { name: 'Share' });
    expect(api.unshare).toHaveBeenCalledTimes(1);
    expect(api.unshare).toHaveBeenCalledWith('l1');
    expect(confirm).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Share link' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Copy link' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Stop sharing' })).not.toBeInTheDocument();
    await waitFor(() => expect(share).toHaveFocus());
    expect(screen.getByRole('status')).toHaveTextContent(
      /^Sharing stopped\. The old link no longer works\.$/,
    );
  });

  it('says why stopping failed and keeps the link (O7)', async () => {
    renderView(sharedDetail, { unshare: ['fail'] });
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Stop sharing' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/^Could not stop sharing the list\.$/);
    expect(linkField()).toHaveValue(link());
    expect(screen.getByRole('button', { name: 'Stop sharing' })).toBeInTheDocument();
  });

  it('removes the stop-sharing alert once stopping succeeds (O7)', async () => {
    renderView(sharedDetail, { unshare: ['fail', 'ok'] });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Stop sharing' }));
    await screen.findByRole('alert');

    await user.click(screen.getByRole('button', { name: 'Stop sharing' }));

    await screen.findByRole('button', { name: 'Share' });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('removes the stop-sharing alert once a copy of the link succeeds (O7)', async () => {
    renderView(sharedDetail, { unshare: ['fail'] });
    const user = userEvent.setup();
    const clipboard = workingClipboard();
    await user.click(await screen.findByRole('button', { name: 'Stop sharing' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/^Could not stop sharing the list\.$/);

    await user.click(screen.getByRole('button', { name: 'Copy link' }));

    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/^Link copied\.$/));
    expect(clipboard()).toBe(link());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('ListView, books (regression)', () => {
  it('still says an empty list is empty (O9)', async () => {
    renderView({ ...privateDetail, bookIds: [], books: [] });

    expect(await screen.findByText('This list is empty.')).toBeInTheDocument();
  });

  it('keeps a "Remove <title>" button on each book (O9)', async () => {
    renderView(privateDetail);

    const items = within(await screen.findByRole('list')).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(
      within(items[0]!).getByRole('button', { name: 'Remove The Left Hand of Darkness' }),
    ).toBeInTheDocument();
    expect(within(items[1]!).getByRole('button', { name: 'Remove Invisible Cities' })).toBeInTheDocument();
  });
});

describe('ListView, a failure repeated (announced again)', () => {
  it('takes the sharing alert away while Share is retried and inserts a new one when it fails again (O7)', async () => {
    const second = held();
    const api = renderView(privateDetail, { share: ['fail', second.outcome] });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Share' }));
    const first = await screen.findByRole('alert');

    await user.click(screen.getByRole('button', { name: 'Share' }));
    await waitFor(() => expect(api.share).toHaveBeenCalledTimes(2));

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    second.settle('fail');
    const again = await screen.findByRole('alert');
    expect(again).toHaveTextContent(/^Could not share the list\.$/);
    expect(again).not.toBe(first);
  });

  it('takes the stop-sharing alert away while Stop sharing is retried and inserts a new one when it fails again (O7)', async () => {
    const second = held();
    const api = renderView(sharedDetail, { unshare: ['fail', second.outcome] });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Stop sharing' }));
    const first = await screen.findByRole('alert');

    await user.click(screen.getByRole('button', { name: 'Stop sharing' }));
    await waitFor(() => expect(api.unshare).toHaveBeenCalledTimes(2));

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    second.settle('fail');
    const again = await screen.findByRole('alert');
    expect(again).toHaveTextContent(/^Could not stop sharing the list\.$/);
    expect(again).not.toBe(first);
  });

  it('takes the copy alert away while the copy is retried and inserts a new one when it fails again (O5)', async () => {
    const second = held();
    const writeText = vi
      .fn<(value: string) => Promise<void>>()
      .mockRejectedValueOnce(new DOMException('denied', 'NotAllowedError'))
      .mockImplementationOnce(async () => {
        await second.outcome;
        throw new DOMException('denied', 'NotAllowedError');
      });
    renderView(sharedDetail);
    const user = userEvent.setup();
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    await user.click(await screen.findByRole('button', { name: 'Copy link' }));
    const first = await screen.findByRole('alert');

    await user.click(screen.getByRole('button', { name: 'Copy link' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(2));

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    second.settle('fail');
    const again = await screen.findByRole('alert');
    expect(again).toHaveTextContent(COPY_FAILED);
    expect(again).not.toBe(first);
  });

  it('inserts a new copy alert when a copy without clipboard fails twice in a row (O5)', async () => {
    renderView(sharedDetail);
    const user = userEvent.setup();
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
    await user.click(await screen.findByRole('button', { name: 'Copy link' }));
    const first = await screen.findByRole('alert');

    await user.click(screen.getByRole('button', { name: 'Copy link' }));

    const again = await screen.findByRole('alert');
    expect(again).toHaveTextContent(COPY_FAILED);
    expect(again).not.toBe(first);
  });
});

describe('ListView, while a sharing request runs', () => {
  it('disables "Share" while sharing runs, so a second click sends no second request (settled in dev)', async () => {
    const pending = held();
    const api = renderView(privateDetail, { share: [pending.outcome] });
    const user = userEvent.setup();
    const share = await screen.findByRole('button', { name: 'Share' });
    await user.click(share);
    await waitFor(() => expect(api.share).toHaveBeenCalledTimes(1));

    expect(share).toBeDisabled();
    await user.click(share);
    expect(api.share).toHaveBeenCalledTimes(1);

    pending.settle('ok');
    const field = await screen.findByRole('textbox', { name: 'Share link' });
    expect(field).toHaveValue(link());
    await waitFor(() => expect(field).toHaveFocus());
  });

  it('disables "Stop sharing" while stopping runs, so a second click sends no second request (settled in dev)', async () => {
    const pending = held();
    const api = renderView(sharedDetail, { unshare: [pending.outcome] });
    const user = userEvent.setup();
    const stop = await screen.findByRole('button', { name: 'Stop sharing' });
    await user.click(stop);
    await waitFor(() => expect(api.unshare).toHaveBeenCalledTimes(1));

    expect(stop).toBeDisabled();
    await user.click(stop);
    expect(api.unshare).toHaveBeenCalledTimes(1);

    pending.settle('ok');
    const share = await screen.findByRole('button', { name: 'Share' });
    await waitFor(() => expect(share).toHaveFocus());
    expect(screen.getByRole('status')).toHaveTextContent(
      /^Sharing stopped\. The old link no longer works\.$/,
    );
  });

  it('empties the status region when sharing fails after a stop, leaving only the alert (settled in dev)', async () => {
    renderView(sharedDetail, { share: ['fail'] });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Stop sharing' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(STOPPED));

    await user.click(screen.getByRole('button', { name: 'Share' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/^Could not share the list\.$/);
    expect(screen.getByRole('status').textContent).toBe('');
  });

  it('gives focus back to "Share" when sharing fails after focus was lost (settled in dev)', async () => {
    const pending = held();
    const api = renderView(privateDetail, { share: [pending.outcome] });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Share' }));
    await waitFor(() => expect(api.share).toHaveBeenCalledTimes(1));
    dropFocus();
    expect(document.body).toHaveFocus();

    pending.settle('fail');

    await screen.findByRole('alert');
    const share = screen.getByRole('button', { name: 'Share' });
    await waitFor(() => expect(share).toHaveFocus());
    expect(share).toBeEnabled();
  });

  it('gives focus back to "Stop sharing" when stopping fails after focus was lost (settled in dev)', async () => {
    const pending = held();
    const api = renderView(sharedDetail, { unshare: [pending.outcome] });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Stop sharing' }));
    await waitFor(() => expect(api.unshare).toHaveBeenCalledTimes(1));
    dropFocus();
    expect(document.body).toHaveFocus();

    pending.settle('fail');

    await screen.findByRole('alert');
    const stop = screen.getByRole('button', { name: 'Stop sharing' });
    await waitFor(() => expect(stop).toHaveFocus());
    expect(stop).toBeEnabled();
  });

  it('leaves focus where the user moved it when sharing fails (settled in dev)', async () => {
    const pending = held();
    const api = renderView(privateDetail, { share: [pending.outcome] });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Share' }));
    await waitFor(() => expect(api.share).toHaveBeenCalledTimes(1));
    const title = screen.getByLabelText('Title');
    await user.click(title);

    pending.settle('fail');

    await screen.findByRole('alert');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Share' })).toBeEnabled());
    expect(title).toHaveFocus();
  });
});

/**
 * Leaves focus nowhere, as a browser does when the focused button gets disabled: jsdom keeps focus on a
 * disabled button and ignores `blur()` on it, so focus goes through another field first.
 */
function dropFocus() {
  const title = screen.getByLabelText('Title');
  act(() => {
    title.focus();
    title.blur();
  });
}
