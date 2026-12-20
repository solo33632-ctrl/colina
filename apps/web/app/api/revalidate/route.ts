import { createHash, timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import {
  MAX_REVALIDATE_BODY_BYTES,
  parseRevalidateBody,
} from '@/lib/revalidate';

// Stage 7a: authenticated cross-app ISR purge endpoint.
//
// apps/admin and apps/web are separate deployments, so a publish in the
// admin cannot purge the public site's cache with its own revalidatePath.
// This endpoint is POST-only, disabled unless REVALIDATE_SECRET is configured
// at 24+ chars, and compares the x-revalidate-secret header in constant time.
// It is outside the i18n proxy matcher, never tracked as a page view, and
// excluded from robots/sitemap by the existing `/api` rules.

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const MIN_SECRET_LENGTH = 24;

function configuredSecret(): string | null {
  const secret = process.env.REVALIDATE_SECRET;
  if (typeof secret !== 'string') {
    return null;
  }
  const trimmed = secret.trim();
  return trimmed.length >= MIN_SECRET_LENGTH ? trimmed : null;
}

function secretsMatch(expected: string, provided: string): boolean {
  const left = createHash('sha256').update(expected, 'utf8').digest();
  const right = createHash('sha256').update(provided, 'utf8').digest();
  return timingSafeEqual(left, right);
}

function json(body: Record<string, unknown>, status: number): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
}

async function readLimitedBody(req: Request): Promise<string | null> {
  const declared = req.headers.get('content-length');
  if (declared !== null) {
    const length = Number(declared);
    if (
      !Number.isFinite(length) ||
      length < 0 ||
      length > MAX_REVALIDATE_BODY_BYTES
    ) {
      return null;
    }
  }
  if (!req.body) {
    return '';
  }
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      if (!value) {
        continue;
      }
      size += value.byteLength;
      if (size > MAX_REVALIDATE_BODY_BYTES) {
        await reader.cancel().catch(() => {});
        return null;
      }
      chunks.push(value);
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // Already cancelled or closed.
    }
  }
  return Buffer.concat(
    chunks.map((chunk) =>
      Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength)
    )
  ).toString('utf8');
}

export async function POST(req: Request) {
  const expectedSecret = configuredSecret();
  if (!expectedSecret) {
    return json({ ok: false, error: 'not_found' }, 404);
  }

  const providedSecret = req.headers.get('x-revalidate-secret') ?? '';
  if (!secretsMatch(expectedSecret, providedSecret)) {
    return json({ ok: false, error: 'unauthorized' }, 401);
  }

  const text = await readLimitedBody(req);
  if (text === null) {
    return json({ ok: false, error: 'invalid_body' }, 400);
  }

  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return json({ ok: false, error: 'invalid_body' }, 400);
  }

  const parsed = parseRevalidateBody(body);
  if (!parsed) {
    return json({ ok: false, error: 'invalid_paths' }, 400);
  }

  for (const path of parsed.cachePaths) {
    // Literal paths must omit the type argument; passing 'page' appends a
    // `/page` tag that does not match the concrete path's implicit cache tag.
    revalidatePath(path);
  }

  return json({ ok: true, revalidated: parsed.cachePaths.length }, 200);
}
