import { revalidatePath } from 'next/cache';

// Revalidate public apps/web paths after admin content mutations.
//
// apps/web and apps/admin are separate Next.js deployments with separate ISR
// caches. The local revalidatePath calls purge THIS app's cache (kept for any
// co-located deployment and existing behavior); the server-to-server POST to
// apps/web's /api/revalidate purges the public deployment's cache. The remote
// call is best-effort and must never throw or fail the admin action.
const LOCALES = ['ar', 'en'] as const;

const MAX_WEBHOOK_PATHS = 50;
const WEBHOOK_TIMEOUT_MS = 3000;
const MIN_SECRET_LENGTH = 24;

let warnedMissingWebhookConfig = false;

function webhookConfig(): { endpoint: string; secret: string } | null {
  const rawUrl = process.env.WEB_REVALIDATE_URL?.trim();
  const rawSecret = process.env.REVALIDATE_SECRET?.trim();

  let endpoint: string | null = null;
  if (rawUrl) {
    try {
      const url = new URL(rawUrl);
      if (url.protocol === 'http:' || url.protocol === 'https:') {
        endpoint = new URL('/api/revalidate', url.origin).toString();
      }
    } catch {
      // Treated like a missing URL below.
    }
  }

  if (!endpoint || !rawSecret || rawSecret.length < MIN_SECRET_LENGTH) {
    if (!warnedMissingWebhookConfig) {
      warnedMissingWebhookConfig = true;
      console.warn(
        '[admin] Web revalidation disabled: set WEB_REVALIDATE_URL (web origin) and REVALIDATE_SECRET (24+ characters).'
      );
    }
    return null;
  }

  return { endpoint, secret: rawSecret };
}

function boundedPaths(paths: string[]): string[] {
  const unique: string[] = [];
  for (const path of paths) {
    if (typeof path !== 'string' || path.length === 0) {
      continue;
    }
    if (!unique.includes(path)) {
      unique.push(path);
    }
    if (unique.length === MAX_WEBHOOK_PATHS) {
      break;
    }
  }
  return unique;
}

function logFailure(error: unknown) {
  const message =
    error instanceof Error ? error.message || error.name : 'unknown error';
  console.warn(`[admin] Web revalidation request failed: ${message}`);
}

/**
 * Sends one best-effort POST to the public app. Exported for deterministic
 * unit testing; never throws.
 */
export async function sendWebRevalidation(paths: string[]): Promise<void> {
  try {
    const config = webhookConfig();
    if (!config) {
      return;
    }
    const payloadPaths = boundedPaths(paths);
    if (payloadPaths.length === 0) {
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), WEBHOOK_TIMEOUT_MS);
    try {
      const response = await fetch(config.endpoint, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-revalidate-secret': config.secret,
        },
        body: JSON.stringify({ paths: payloadPaths }),
        signal: controller.signal,
      });
      if (!response.ok) {
        console.warn(
          `[admin] Web revalidation request failed: HTTP ${response.status}`
        );
      }
    } catch (error) {
      logFailure(error);
    } finally {
      clearTimeout(timer);
    }
  } catch (error) {
    logFailure(error);
  }
}

// Expands app-router paths to both locales: '/' → '/ar' + '/en',
// '/categories/x' → '/ar/categories/x' + '/en/categories/x'.
export function revalidateWebPaths(paths: string[]) {
  for (const path of paths) {
    for (const locale of LOCALES) {
      revalidatePath(`/${locale}${path === '/' ? '' : path}`, 'page');
    }
  }
  // Every DB-driven mutation that can change the sitemap also includes '/'.
  // Purge the sitemap route remotely as well; the admin app has no sitemap of
  // its own, so it is added only to the webhook payload, not the local loop.
  const remotePaths = paths.includes('/') ? [...paths, '/sitemap.xml'] : paths;
  void sendWebRevalidation(remotePaths);
}
