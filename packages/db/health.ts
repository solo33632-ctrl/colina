import type { PrismaClient } from './prisma/generated/client';

// Shared liveness check for both apps' `/api/health` routes (Stage 4f).
//
// The query is deliberately the smallest one PostgreSQL can answer. The
// timeout is a hard ceiling: a database that accepts the TCP connection but
// never replies must not hold the endpoint open until the platform's own
// timeout fires. The loser of the race is not cancelled (Prisma has no
// cancellation API), but the response has already been decided.
export const HEALTH_TIMEOUT_MS = 3_000;

type HealthDatabase = Pick<PrismaClient, '$queryRaw'>;

export async function checkDatabaseHealth(
  db: HealthDatabase,
  timeoutMs = HEALTH_TIMEOUT_MS
): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;

  try {
    await Promise.race([
      db.$queryRaw`SELECT 1`,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error('health check timed out')),
          timeoutMs
        );
      }),
    ]);
    return true;
  } catch {
    return false;
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

/**
 * The one response shape both health endpoints return.
 *
 * `no-store` keeps every proxy/CDN from caching a transient failure (or a
 * recovery) as if it were current. `X-Robots-Tag` repeats the no-index policy
 * for crawlers that never fetch robots.txt. No version, host, environment,
 * stack or database error text is ever added.
 */
export function healthResponse(ok: boolean): Response {
  return Response.json(
    { status: ok ? 'ok' : 'error' },
    {
      status: ok ? 200 : 503,
      headers: {
        'Cache-Control': 'no-store',
        'X-Robots-Tag': 'noindex, nofollow',
      },
    }
  );
}
