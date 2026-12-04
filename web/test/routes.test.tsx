// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Root } from '../src/Root';

const DEAD = 'This link does not work any more.';

const fetchMock = vi.fn<typeof fetch>();

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Root />
    </MemoryRouter>,
  );
}

function requestedUrls() {
  return fetchMock.mock.calls.map(([url]) => String(url));
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Root routes', () => {
  it.each(['/shared/tok123', '/shared/tok123/'])(
    'opens the public page at %s without sign-in, reading the list anonymously (R1)',
    async (path) => {
      fetchMock.mockReturnValue(new Promise<never>(() => {}));
      renderAt(path);

      expect(
        await screen.findByRole('heading', { level: 1, name: 'Shared reading list' }),
      ).toBeInTheDocument();
      expect(screen.getByText('Loading…')).toBeInTheDocument();
      expect(screen.queryByText('Who are you?')).not.toBeInTheDocument();
      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [url, init] = fetchMock.mock.calls[0]!;
      expect(url).toBe('/api/shared/tok123');
      expect(new Headers(init?.headers).has('Authorization')).toBe(false);
    },
  );

  it.each(['/', '/lists/l1'])('shows the sign-in screen at %s as before (R2)', async (path) => {
    fetchMock.mockImplementation(async () =>
      Response.json([{ id: 'alice', name: 'Alice' }], { status: 200 }),
    );
    renderAt(path);

    expect(await screen.findByRole('button', { name: 'Alice' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Reading lists' })).toBeInTheDocument();
    expect(screen.getByText('Who are you?')).toBeInTheDocument();
    expect(requestedUrls()).toContain('/api/users');
  });

  it('leaves the robots and referrer meta to the public page only (S9)', async () => {
    fetchMock.mockImplementation(async () => Response.json([{ id: 'alice', name: 'Alice' }]));
    renderAt('/');

    await screen.findByRole('button', { name: 'Alice' });

    expect(document.head.querySelector('meta[name="robots"]')).toBeNull();
    expect(document.head.querySelector('meta[name="referrer"]')).toBeNull();
  });

  it.each(['/shared', '/shared/', '/shared/a/b'])(
    'shows only the dead-link message at %s without calling the API (R3)',
    async (path) => {
      const { container } = renderAt(path);

      expect(await screen.findByRole('heading', { level: 1, name: DEAD })).toBeInTheDocument();
      expect((container.textContent ?? '').trim()).toBe(DEAD);
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it('keeps an encoded slash inside the token instead of reaching another API route (R4)', async () => {
    fetchMock.mockReturnValue(new Promise<never>(() => {}));
    renderAt('/shared/..%2Fusers');

    await screen.findByRole('heading', { level: 1, name: 'Shared reading list' });

    expect(requestedUrls()).toEqual(['/api/shared/..%2Fusers']);
    expect(requestedUrls()).not.toContain('/api/users');
  });
});
