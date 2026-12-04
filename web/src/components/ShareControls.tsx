import { useEffect, useRef, useState } from 'react';
import type { Client, ReadingList } from '../api';

type Sharing = Pick<ReadingList, 'visibility' | 'shareToken'>;

const COPIED = 'Link copied.';
const STOPPED = 'Sharing stopped. The old link no longer works.';
const COPY_FAILED = 'Could not copy the link. It is selected: copy it by hand.';

function shareLink(token: string) {
  return `${window.location.origin}/shared/${encodeURIComponent(token)}`;
}

/**
 * The owner's sharing block: "Share" on a private list; the link, "Copy link" and "Stop sharing" on a
 * shared one. Outcomes are announced in a status region that is always present, failures in an alert.
 */
export function ShareControls({
  api,
  id,
  shareToken,
  onChange,
}: {
  api: Client;
  id: string;
  /** The list's token while it is shared, undefined while it is private. */
  shareToken: string | undefined;
  onChange: (sharing: Sharing) => void;
}) {
  const [status, setStatus] = useState('');
  // Each failure gets its own id, used as the alert's key: a repeated failure inserts a new node, so it is
  // announced again even with the same text.
  const [alert, setAlert] = useState<{ text: string; id: number } | null>(null);
  const failures = useRef(0);
  const field = useRef<HTMLInputElement>(null);
  const shareButton = useRef<HTMLButtonElement>(null);
  const stopButton = useRef<HTMLButtonElement>(null);
  const focusNext = useRef<'field' | 'share' | 'stop' | null>(null);
  // The request in flight: its button is disabled until it settles, so it cannot be sent twice.
  const [busy, setBusy] = useState<'share' | 'stop' | null>(null);
  const link = shareToken ? shareLink(shareToken) : null;

  // Once a request has settled: on success focus goes to what replaced the button; on failure it goes
  // back to the button, re-enabled, if disabling it had left focus nowhere.
  useEffect(() => {
    if (busy) return;
    const target = focusNext.current;
    focusNext.current = null;
    if (target === 'field') field.current?.focus();
    if (target === 'share') shareButton.current?.focus();
    if (target === 'stop') stopButton.current?.focus();
  }, [link, busy]);

  /** Shows `text` in a new alert node, and empties the status: an old outcome must not sit beside it. */
  function fail(text: string) {
    failures.current += 1;
    setAlert({ text, id: failures.current });
    setStatus('');
  }

  /** Whether focus was lost, as when the focused button gets disabled. */
  function focusLost() {
    return document.activeElement === null || document.activeElement === document.body;
  }

  async function share() {
    setAlert(null);
    setBusy('share');
    try {
      const list = await api.share(id);
      focusNext.current = 'field';
      setStatus('');
      onChange({ visibility: list.visibility, shareToken: list.shareToken });
    } catch {
      if (focusLost()) focusNext.current = 'share';
      fail('Could not share the list.');
    } finally {
      setBusy(null);
    }
  }

  async function stop() {
    setAlert(null);
    setBusy('stop');
    try {
      await api.unshare(id);
      focusNext.current = 'share';
      setStatus(STOPPED);
      onChange({ visibility: 'private', shareToken: undefined });
    } catch {
      if (focusLost()) focusNext.current = 'stop';
      fail('Could not stop sharing the list.');
    } finally {
      setBusy(null);
    }
  }

  async function copy(value: string) {
    // Emptied first, so that a second copy, or a second failure, is announced again.
    setStatus('');
    setAlert(null);
    try {
      if (!navigator.clipboard) throw new Error('No clipboard');
      await navigator.clipboard.writeText(value);
      setStatus(COPIED);
    } catch {
      field.current?.focus();
      field.current?.select();
      fail(COPY_FAILED);
    }
  }

  return (
    <div className="share">
      {link ? (
        <>
          <label htmlFor="share-link">Share link</label>
          <div className="share-row">
            <input id="share-link" ref={field} type="text" readOnly value={link} />
            <button type="button" onClick={() => copy(link)}>
              Copy link
            </button>
            <button ref={stopButton} type="button" onClick={stop} disabled={busy === 'stop'}>
              Stop sharing
            </button>
          </div>
        </>
      ) : (
        <div className="share-row">
          <button ref={shareButton} type="button" onClick={share} disabled={busy === 'share'}>
            Share
          </button>
        </div>
      )}
      {alert && (
        <p key={alert.id} role="alert">
          {alert.text}
        </p>
      )}
      <p role="status" className="share-status">
        {status}
      </p>
    </div>
  );
}
