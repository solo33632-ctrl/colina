import { prisma } from '@colina/db';
import { checkDatabaseHealth, healthResponse } from '@colina/db/health';

// Stage 4f: unauthenticated liveness endpoint for an uptime monitor.
//
// The admin proxy matcher excludes every `/api` path, so this route is
// reachable without a session exactly like the NextAuth handlers. It is
// listed in the permission guard's public-route allowlist so that exclusion
// is explicit and tested. It never calls the page-view tracker or the
// security-event rate limiter, and returns only `{"status":"ok"}` or
// `{"status":"error"}` — never a version, host, environment, stack or
// database error.
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET() {
  return healthResponse(await checkDatabaseHealth(prisma));
}
