import { beforeEach, describe, expect, it, vi } from 'vitest';

const { queryRaw } = vi.hoisted(() => ({ queryRaw: vi.fn() }));

vi.mock('@colina/db', () => ({
  prisma: { $queryRaw: queryRaw },
}));

import { GET } from '../app/api/health/route';

describe('web /api/health', () => {
  beforeEach(() => {
    queryRaw.mockReset();
  });

  it('returns 200 {"status":"ok"} when the database answers', async () => {
    queryRaw.mockResolvedValue([{ '?column?': 1 }]);

    const response = await GET();

    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    await expect(response.json()).resolves.toEqual({ status: 'ok' });
  });

  it('returns 503 {"status":"error"} when the database fails', async () => {
    queryRaw.mockRejectedValue(new Error('connection refused'));

    const response = await GET();

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({ status: 'error' });
  });
});
