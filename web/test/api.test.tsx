// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, client } from '../src/api';

const sharedAnswer = {
  name: 'Summer reads',
  books: [
    { title: 'The Left Hand of Darkness', author: 'Ursula K. Le Guin' },
    { title: 'Invisible Cities', author: 'Italo Calvino' },
  ],
};
const sharedList = {
  id: 'l1',
  ownerId: 'alice',
  name: 'Summer reads',
  bookIds: ['b1', 'b2'],
  createdAt: '',
  visibility: 'shared',
  shareToken: 'tok123',
};

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

const fetchMock = vi.fn<typeof fetch>();

/** The URL, method and headers of the only `fetch` call. */
function onlyRequest() {
  expect(fetchMock).toHaveBeenCalledTimes(1);
  const [url, init] = fetchMock.mock.calls[0]!;
  return { url, method: init?.method, headers: new Headers(init?.headers) };
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('client.shared', () => {
  it('reads a shared list anonymously and resolves with the body (C1)', async () => {
    fetchMock.mockResolvedValue(json(200, sharedAnswer));

    const result = await client(null).shared('tok123');

    const request = onlyRequest();
    expect(request.url).toBe('/api/shared/tok123');
    expect(request.method).toBe('GET');
    expect(request.headers.has('Authorization')).toBe(false);
    expect(result).toEqual(sharedAnswer);
  });

  it('encodes the token in the path (C1)', async () => {
    fetchMock.mockResolvedValue(json(200, sharedAnswer));

    await client(null).shared('a/b');

    expect(onlyRequest().url).toBe('/api/shared/a%2Fb');
  });

  it('rejects with an ApiError of status 404 on a dead link (C3)', async () => {
    fetchMock.mockResolvedValue(json(404, { error: 'not found' }));

    const failure = client(null).shared('tok123');

    await expect(failure).rejects.toBeInstanceOf(ApiError);
    await expect(failure).rejects.toMatchObject({ status: 404 });
  });
});

describe('client.share and client.unshare', () => {
  it('shares a list as its owner and resolves with the list (C2)', async () => {
    fetchMock.mockResolvedValue(json(200, sharedList));

    const result = await client('alice').share('l1');

    const request = onlyRequest();
    expect(request.url).toBe('/api/lists/l1/share');
    expect(request.method).toBe('POST');
    expect(request.headers.get('Authorization')).toBe('Bearer alice');
    expect(result).toEqual(sharedList);
  });

  it('stops sharing a list as its owner and resolves undefined on 204 (C2)', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));

    const result = await client('alice').unshare('l1');

    const request = onlyRequest();
    expect(request.url).toBe('/api/lists/l1/share');
    expect(request.method).toBe('DELETE');
    expect(request.headers.get('Authorization')).toBe('Bearer alice');
    expect(result).toBeUndefined();
  });
});

/** An answer of the export route: a Markdown body with the given headers. */
function markdown(body: string, headers: Record<string, string>) {
  return new Response(body, {
    status: 200,
    headers: { 'Content-Type': 'text/markdown; charset=utf-8', ...headers },
  });
}

const SUMMER_READS_MD = '# Summer reads\n\n- *The Left Hand of Darkness* — Ursula K. Le Guin\n';
const SUMMER_READS_FILE = { 'Content-Disposition': 'attachment; filename="summer-reads.md"' };

describe('client.exportMarkdown (F5)', () => {
  it('asks for the Markdown export of the list as its owner', async () => {
    fetchMock.mockResolvedValue(markdown(SUMMER_READS_MD, SUMMER_READS_FILE));

    await client('alice').exportMarkdown('l1');

    const request = onlyRequest();
    expect(request.url).toBe('/api/lists/l1/export.md');
    // `fetch` sends GET when no method is given.
    expect(request.method ?? 'GET').toBe('GET');
    expect(request.headers.get('Authorization')).toBe('Bearer alice');
  });

  // `Response.blob()` gives Node's Blob, not jsdom's: `instanceof Blob` would fail on the right code, so the
  // test reads the Blob's bytes instead.
  it('resolves with the body as a Blob of its exact bytes', async () => {
    fetchMock.mockResolvedValue(markdown(SUMMER_READS_MD, SUMMER_READS_FILE));

    const { blob } = await client('alice').exportMarkdown('l1');

    expect(blob.size).toBe(new TextEncoder().encode(SUMMER_READS_MD).length);
    expect(await blob.text()).toBe(SUMMER_READS_MD);
  });

  it.each(['summer-reads.md', 'holidays.md'])(
    'takes the file name %s from Content-Disposition',
    async (name) => {
      fetchMock.mockResolvedValue(
        markdown(SUMMER_READS_MD, { 'Content-Disposition': `attachment; filename="${name}"` }),
      );

      const { filename } = await client('alice').exportMarkdown('l1');

      expect(filename).toBe(name);
    },
  );

  it.each([
    ['there is no Content-Disposition', {}],
    ['Content-Disposition has no file name', { 'Content-Disposition': 'attachment' }],
    ['the file name is empty', { 'Content-Disposition': 'attachment; filename=""' }],
    ['the file name is unquoted', { 'Content-Disposition': 'attachment; filename=holidays.md' }],
  ])('names the file "reading-list.md" when %s', async (_, headers: Record<string, string>) => {
    fetchMock.mockResolvedValue(markdown(SUMMER_READS_MD, headers));

    const { filename } = await client('alice').exportMarkdown('l1');

    expect(filename).toBe('reading-list.md');
  });

  it.each([404, 500])('rejects with an ApiError of status %i on a failed answer', async (status) => {
    fetchMock.mockResolvedValue(json(status, { error: 'boom' }));

    const failure = client('alice').exportMarkdown('l1');

    await expect(failure).rejects.toBeInstanceOf(ApiError);
    await expect(failure).rejects.toMatchObject({ status });
  });
});
