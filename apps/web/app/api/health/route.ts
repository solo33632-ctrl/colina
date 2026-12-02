import { prisma } from '@colina/db';
import { checkDatabaseHealth, healthResponse } from '@colina/db/health';

// Stage 4f: unauthenticated liveness endpoint for an uptime monitor.
//
// This route is outside the i18n proxy matcher (which excludes `/api`), never
// calls the page-view tracker or the security-event rate limiter, and returns
// only `{"status":"ok"}` or `{"status":"error"}` — never a version, host,
// environment, stack or database error.
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET() {
  return healthResponse(await checkDatabaseHealth(prisma));
}
