import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { revalidatePath } = vi.hoisted(() => ({ revalidatePath: vi.fn() }));

vi.mock('next/cache', () => ({ revalidatePath }));

const SECRET = 'admin-test-revalidate-secret-24-chars';

type RevalidateWebModule = typeof import('./revalidate-web');

async function freshModule(): Promise<RevalidateWebModule> {
  vi.resetModules();
  return import('./revalidate-web');
}

function okFetch() {
  return vi.fn(async () => ({ ok: true, status: 200 }) as Response);
}

describe('revalidate-web — cross-app webhook helper', () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    revalidatePath.mockReset();
    vi.stubEnv('WEB_REVALIDATE_URL', '');
    vi.stubEnv('REVALIDATE_SECRET', '');
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('is a no-op with one warning per process when the env is missing, while local revalidation still runs', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fetchMock = okFetch();
    vi.stubGlobal('fetch', fetchMock);
    const { revalidateWebPaths, sendWebRevalidation } = await freshModule();

    revalidateWebPaths(['/', '/categories']);
    await sendWebRevalidation(['/machines']);
    await sendWebRevalidation(['/partners']);

    expect(revalidatePath.mock.calls).toEqual([
      ['/ar', 'page'],
      ['/en', 'page'],
      ['/ar/categories', 'page'],
      ['/en/categories', 'page'],
    ]);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]?.[0]).toContain('WEB_REVALIDATE_URL');
    expect(warn.mock.calls[0]?.[0]).toContain('REVALIDATE_SECRET');
  });

  it('treats a short secret or invalid URL as unconfigured', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fetchMock = okFetch();
    vi.stubGlobal('fetch', fetchMock);

    vi.stubEnv('WEB_REVALIDATE_URL', 'http://localhost:3000');
    vi.stubEnv('REVALIDATE_SECRET', 'too-short');
    let mod = await freshModule();
    await mod.sendWebRevalidation(['/categories']);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledTimes(1);

    vi.stubEnv('WEB_REVALIDATE_URL', 'not a url');
    vi.stubEnv('REVALIDATE_SECRET', SECRET);
    mod = await freshModule();
    await mod.sendWebRevalidation(['/categories']);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it('posts one deduped, bounded request to the web origin with the secret header', async () => {
    vi.stubEnv('WEB_REVALIDATE_URL', 'https://www.example.com/ignored?x=1');
    vi.stubEnv('REVALIDATE_SECRET', SECRET);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fetchMock = okFetch();
    vi.stubGlobal('fetch', fetchMock);
    const { sendWebRevalidation } = await freshModule();

    const paths = [
      '/categories',
      '/categories',
      '/',
      ...Array.from({ length: 60 }, (_, index) => `/machines/machine-${index}`),
    ];
    await sendWebRevalidation(paths);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe('https://www.example.com/api/revalidate');
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual({
      'content-type': 'application/json',
      'x-revalidate-secret': SECRET,
    });
    expect(init.signal).toBeInstanceOf(AbortSignal);
    const body = JSON.parse(String(init.body)) as { paths: string[] };
    expect(body.paths).toHaveLength(50);
    expect(new Set(body.paths).size).toBe(50);
    expect(body.paths.slice(0, 3)).toEqual([
      '/categories',
      '/',
      '/machines/machine-0',
    ]);
    expect(warn).not.toHaveBeenCalled();
  });

  it('keeps the synchronous revalidateWebPaths signature and local revalidation', async () => {
    vi.stubEnv('WEB_REVALIDATE_URL', 'http://localhost:3000');
    vi.stubEnv('REVALIDATE_SECRET', SECRET);
    const fetchMock = okFetch();
    vi.stubGlobal('fetch', fetchMock);
    const { revalidateWebPaths } = await freshModule();

    const result = revalidateWebPaths(['/machines/belt-500']);
    expect(result).toBeUndefined();
    expect(revalidatePath.mock.calls).toEqual([
      ['/ar/machines/belt-500', 'page'],
      ['/en/machines/belt-500', 'page'],
    ]);
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
  });

  it('includes the sitemap in the remote payload when the home page changes', async () => {
    vi.stubEnv('WEB_REVALIDATE_URL', 'http://localhost:3000');
    vi.stubEnv('REVALIDATE_SECRET', SECRET);
    const fetchMock = okFetch();
    vi.stubGlobal('fetch', fetchMock);
    const { revalidateWebPaths } = await freshModule();

    revalidateWebPaths(['/', '/categories']);
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(JSON.parse(String(init.body))).toEqual({
      paths: ['/', '/categories', '/sitemap.xml'],
    });
  });

  it('aborts after 3 seconds and resolves without throwing', async () => {
    vi.useFakeTimers();
    vi.stubEnv('WEB_REVALIDATE_URL', 'http://localhost:3000');
    vi.stubEnv('REVALIDATE_SECRET', SECRET);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fetchMock = vi.fn(
      (_url: string, init?: RequestInit) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () =>
            reject(new Error('aborted'))
          );
        })
    );
    vi.stubGlobal('fetch', fetchMock);
    const { sendWebRevalidation } = await freshModule();

    const pending = sendWebRevalidation(['/categories']);
    await vi.advanceTimersByTimeAsync(2999);
    expect(warn).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await expect(pending).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).not.toContain(SECRET);
  });

  it('logs one short line without the secret on network, HTTP and thrown failures', async () => {
    vi.stubEnv('WEB_REVALIDATE_URL', 'http://localhost:3000');
    vi.stubEnv('REVALIDATE_SECRET', SECRET);

    const cases = [
      vi.fn(async () => {
        throw new Error('ECONNREFUSED');
      }),
      vi.fn(async () => {
        throw new Error('synchronous problem');
      }),
      vi.fn(async () => ({ ok: false, status: 401 }) as Response),
    ];
    for (const fetchMock of cases) {
      vi.unstubAllGlobals();
      vi.stubGlobal('fetch', fetchMock);
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const mod = await freshModule();
      await expect(
        mod.sendWebRevalidation(['/categories'])
      ).resolves.toBeUndefined();
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(warn).toHaveBeenCalledTimes(1);
      const line = String(warn.mock.calls[0]?.[0]);
      expect(line).toMatch(/^\[admin\] Web revalidation request failed:/);
      expect(line).not.toContain(SECRET);
      warn.mockRestore();
    }
  });

  it('never calls fetch when the path list has no usable paths', async () => {
    vi.stubEnv('WEB_REVALIDATE_URL', 'http://localhost:3000');
    vi.stubEnv('REVALIDATE_SECRET', SECRET);
    const fetchMock = okFetch();
    vi.stubGlobal('fetch', fetchMock);
    const { sendWebRevalidation } = await freshModule();

    await sendWebRevalidation([]);
    await sendWebRevalidation(['']);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
