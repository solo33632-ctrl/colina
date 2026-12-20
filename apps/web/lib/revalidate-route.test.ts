import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { revalidatePath } = vi.hoisted(() => ({ revalidatePath: vi.fn() }));

vi.mock('next/cache', () => ({ revalidatePath }));

import { POST, dynamic, runtime } from '../app/api/revalidate/route';

const SECRET = 'test-revalidate-secret-at-least-24-chars';

function post(options: {
  body?: BodyInit | null;
  headers?: Record<string, string>;
}) {
  return new Request('http://localhost:3000/api/revalidate', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...options.headers,
    },
    body: options.body ?? null,
  });
}

describe('POST /api/revalidate', () => {
  beforeEach(() => {
    revalidatePath.mockReset();
    vi.unstubAllEnvs();
    vi.stubEnv('REVALIDATE_SECRET', '');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('is a dynamic Node route', () => {
    expect(dynamic).toBe('force-dynamic');
    expect(runtime).toBe('nodejs');
  });

  it('is disabled with 404 when the secret is missing or too short', async () => {
    for (const value of ['', 'short', 'x'.repeat(23)]) {
      vi.stubEnv('REVALIDATE_SECRET', value);
      const response = await POST(
        post({
          body: JSON.stringify({ paths: ['/categories'] }),
          headers: { 'x-revalidate-secret': value },
        })
      );
      expect(response.status, value).toBe(404);
      expect(response.headers.get('cache-control')).toBe('no-store');
      await expect(response.json()).resolves.toEqual({
        ok: false,
        error: 'not_found',
      });
      expect(revalidatePath).not.toHaveBeenCalled();
    }
  });

  it('returns 401 with a generic body for a missing or wrong secret', async () => {
    vi.stubEnv('REVALIDATE_SECRET', SECRET);
    const headerCases: Record<string, string>[] = [
      {},
      { 'x-revalidate-secret': 'wrong-secret-but-long-enough-123456' },
      { 'x-revalidate-secret': SECRET.slice(0, -1) },
    ];
    for (const headers of headerCases) {
      const response = await POST(
        post({
          body: JSON.stringify({ paths: ['/categories'] }),
          headers,
        })
      );
      expect(response.status).toBe(401);
      expect(response.headers.get('cache-control')).toBe('no-store');
      await expect(response.json()).resolves.toEqual({
        ok: false,
        error: 'unauthorized',
      });
    }
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it('returns 400 for malformed JSON and oversized bodies', async () => {
    vi.stubEnv('REVALIDATE_SECRET', SECRET);
    const headers = { 'x-revalidate-secret': SECRET };

    const malformed = await POST(post({ body: '{', headers }));
    expect(malformed.status).toBe(400);
    expect(malformed.headers.get('cache-control')).toBe('no-store');
    await expect(malformed.json()).resolves.toEqual({
      ok: false,
      error: 'invalid_body',
    });

    const oversizedBody = JSON.stringify({
      paths: ['/categories'],
      padding: 'x'.repeat(8 * 1024),
    });
    const oversized = await POST(post({ body: oversizedBody, headers }));
    expect(oversized.status).toBe(400);
    await expect(oversized.json()).resolves.toEqual({
      ok: false,
      error: 'invalid_body',
    });

    const declaredTooLarge = await POST(
      post({
        body: JSON.stringify({ paths: ['/categories'] }),
        headers: { ...headers, 'content-length': String(9 * 1024) },
      })
    );
    expect(declaredTooLarge.status).toBe(400);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it('returns 400 and revalidates nothing when any path is outside the allowlist', async () => {
    vi.stubEnv('REVALIDATE_SECRET', SECRET);
    for (const body of [
      { paths: ['/categories/ok', '/admin'] },
      { paths: ['/categories/ok', '/api/contact'] },
      { paths: [] },
      { paths: ['/categories?' + 'a'] },
      {
        paths: Array.from(
          { length: 51 },
          (_, index) => `/categories/c-${index}`
        ),
      },
      {},
    ]) {
      const response = await POST(
        post({
          body: JSON.stringify(body),
          headers: { 'x-revalidate-secret': SECRET },
        })
      );
      expect(response.status, JSON.stringify(body).slice(0, 80)).toBe(400);
      expect(response.headers.get('cache-control')).toBe('no-store');
      await expect(response.json()).resolves.toEqual({
        ok: false,
        error: 'invalid_paths',
      });
    }
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it('revalidates expanded locale paths with 200 and no-store', async () => {
    vi.stubEnv('REVALIDATE_SECRET', SECRET);
    const response = await POST(
      post({
        body: JSON.stringify({
          paths: [
            '/',
            '/categories',
            '/ar',
            '/en/machines/belt-500',
            '/sitemap.xml',
          ],
        }),
        headers: { 'x-revalidate-secret': SECRET },
      })
    );

    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    await expect(response.json()).resolves.toEqual({
      ok: true,
      revalidated: 6,
    });
    expect(revalidatePath.mock.calls).toEqual([
      ['/ar'],
      ['/en'],
      ['/ar/categories'],
      ['/en/categories'],
      ['/en/machines/belt-500'],
      ['/sitemap.xml'],
    ]);
  });
});
