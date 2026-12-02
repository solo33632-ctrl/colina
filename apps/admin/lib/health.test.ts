import { beforeEach, describe, expect, it, vi } from 'vitest';

const { queryRaw } = vi.hoisted(() => ({ queryRaw: vi.fn() }));

vi.mock('@colina/db', () => ({
  prisma: { $queryRaw: queryRaw },
}));

import { GET } from '../app/api/health/route';

describe('admin /api/health', () => {
  beforeEach(() => {
    queryRaw.mockReset();
  });

  it('returns 200 {"status":"ok"} when the database answers', async () => {
    queryRaw.mockResolvedValue([{ '?column?': 1 }]);

    const response = await GET();

    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('x-robots-tag')).toBe('noindex, nofollow');
    await expect(response.json()).resolves.toEqual({ status: 'ok' });
  });

  it('returns 503 {"status":"error"} without leaking the database error', async () => {
    queryRaw.mockRejectedValue(new Error('password authentication failed'));

    const response = await GET();
    const body = await response.text();

    expect(response.status).toBe(503);
    expect(body).toBe('{"status":"error"}');
    expect(body).not.toContain('password');
    expect(body).not.toContain('authentication');
  });
});
