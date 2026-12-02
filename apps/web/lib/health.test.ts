import { describe, expect, it, vi } from 'vitest';
import {
  checkDatabaseHealth,
  HEALTH_TIMEOUT_MS,
  healthResponse,
} from '@colina/db/health';

describe('checkDatabaseHealth', () => {
  it('reports healthy when SELECT 1 resolves', async () => {
    const queryRaw = vi.fn().mockResolvedValue([{ '?column?': 1 }]);

    await expect(
      checkDatabaseHealth({ $queryRaw: queryRaw } as never)
    ).resolves.toBe(true);
    expect(queryRaw).toHaveBeenCalledTimes(1);
  });

  it('reports unhealthy when the database rejects', async () => {
    const queryRaw = vi.fn().mockRejectedValue(new Error('connection lost'));

    await expect(
      checkDatabaseHealth({ $queryRaw: queryRaw } as never)
    ).resolves.toBe(false);
  });

  it('reports unhealthy when the query never answers', async () => {
    const never = new Promise<never>(() => {});

    await expect(
      checkDatabaseHealth({ $queryRaw: () => never } as never, 10)
    ).resolves.toBe(false);
  });

  it('uses the documented three-second default', () => {
    expect(HEALTH_TIMEOUT_MS).toBe(3_000);
  });
});

describe('healthResponse', () => {
  it('returns the exact ok body with no-store and no-index headers', async () => {
    const response = healthResponse(true);

    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('x-robots-tag')).toBe('noindex, nofollow');
    await expect(response.json()).resolves.toEqual({ status: 'ok' });
  });

  it('returns the exact error body with 503 and no internal detail', async () => {
    const response = healthResponse(false);

    expect(response.status).toBe(503);
    expect(response.headers.get('cache-control')).toBe('no-store');
    await expect(response.json()).resolves.toEqual({ status: 'error' });
  });
});
