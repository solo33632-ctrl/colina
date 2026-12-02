import { createHash } from 'node:crypto';
import type { PrismaClient } from './prisma/generated/client';

// Stage 4f: server-error capture for both apps, without a monitoring SDK.
//
// The two `instrumentation.ts` files call `captureRequestError` from Next's
// `onRequestError` hook. The hook is deliberately fire-and-forget: the
// function below catches everything, and the caller does not await it, so a
// slow or unavailable database can never delay or fail a response.
//
// Nothing that could identify a visitor is stored. The only request field
// read is the path (query string stripped); headers, cookies, bodies, IPs and
// user input are never touched. Messages and stacks are redacted for
// email/token-shaped text before they are truncated and written.

export type ErrorLogSource = 'web' | 'admin';

export const MAX_ROUTE_LENGTH = 500;
export const MAX_MESSAGE_LENGTH = 500;
export const MAX_STACK_LENGTH = 2_000;
export const MAX_STACK_LINES = 8;
export const MAX_DIGEST_LENGTH = 200;

/** New fingerprints a single process may write per minute. */
export const FLOOD_LIMIT = 20;
export const FLOOD_WINDOW_MS = 60_000;

export const RESOLVED_RETENTION_MS = 30 * 24 * 60 * 60 * 1_000;
export const UNRESOLVED_RETENTION_MS = 90 * 24 * 60 * 60 * 1_000;
export const RETENTION_INTERVAL_MS = 60 * 60 * 1_000;
export const RETENTION_BATCH = 100;

type ErrorLogDatabase = Pick<PrismaClient, 'errorLog'>;

export type RequestErrorInput = {
  source: ErrorLogSource;
  error: unknown;
  request: { path?: string };
  context?: { routePath?: string };
};

export type ErrorLogEntry = {
  source: ErrorLogSource;
  route: string;
  message: string;
  digest: string | null;
  stackTop: string;
  fingerprint: string;
  count: number;
  firstSeenAt: Date;
  lastSeenAt: Date;
  resolved: boolean;
};

// Email addresses and common token shapes. The long-secret rule is
// deliberately broad: over-redacting a message is harmless, leaking a bearer
// token or API key into a database that staff can read is not.
const EMAIL_PATTERN = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
// Error text often includes the address a connection failed to reach. The
// request's own IP is never read, but an IPv4 in a message or stack is still
// visitor-adjacent data and is removed with the same placeholder.
const IPV4_PATTERN = /\b(?:\d{1,3}\.){3}\d{1,3}\b/g;
const AUTH_HEADER_PATTERN = /\b(?:Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi;
const JWT_PATTERN =
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g;
const NAMED_KEY_PATTERN = /\b(?:sk|pk|rk)_(?:live_|test_)?[A-Za-z0-9]{8,}\b/g;
const LONG_SECRET_PATTERN =
  /\b(?:[A-Fa-f0-9]{32,}|[A-Za-z0-9+/_-]{40,}={0,2})\b/g;

/** Replaces email-, IP- and token-shaped text with fixed placeholders. */
export function redactSensitive(value: string): string {
  return value
    .replace(EMAIL_PATTERN, '[redacted-email]')
    .replace(IPV4_PATTERN, '[redacted-ip]')
    .replace(AUTH_HEADER_PATTERN, '[redacted-token]')
    .replace(JWT_PATTERN, '[redacted-token]')
    .replace(NAMED_KEY_PATTERN, '[redacted-token]')
    .replace(LONG_SECRET_PATTERN, '[redacted-token]');
}

/** Caps a string at `max` characters, marking the cut with an ellipsis. */
export function truncate(value: string, max: number): string {
  if (max <= 0) {
    return '';
  }
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

/** Keeps only the path: no query string, no fragment, no absolute URL. */
export function normalizeRoute(path: string | undefined): string {
  const raw = path ?? '/';
  const withoutQuery = raw.split(/[?#]/, 1)[0] || '/';
  const withSlash = withoutQuery.startsWith('/')
    ? withoutQuery
    : `/${withoutQuery}`;
  // A path segment can itself be an email or a token; the same redaction as
  // the message applies before the value is stored or fingerprinted.
  return truncate(redactSensitive(withSlash), MAX_ROUTE_LENGTH);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function readDigest(error: unknown): string | null {
  if (!isRecord(error)) {
    return null;
  }
  const digest = error.digest;
  if (typeof digest !== 'string' || digest.length === 0) {
    return null;
  }
  return truncate(digest, MAX_DIGEST_LENGTH);
}

function readMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message || error.name || 'Unknown error';
  }
  if (typeof error === 'string') {
    return error || 'Unknown error';
  }
  if (isRecord(error) && typeof error.message === 'string') {
    return error.message || 'Unknown error';
  }
  return 'Unknown error';
}

function readStackTop(error: unknown): string {
  if (!(error instanceof Error) || typeof error.stack !== 'string') {
    return '';
  }
  return error.stack.split('\n').slice(0, MAX_STACK_LINES).join('\n');
}

/**
 * Next uses thrown errors for `notFound()` and `redirect()`. Those are normal
 * control flow, not failures, so they must never become rows. The digest is
 * the stable marker; the message fallbacks cover older Next shapes.
 */
export function isIgnorableError(error: unknown): boolean {
  const digest = readDigest(error) ?? '';
  if (
    digest === 'NEXT_NOT_FOUND' ||
    digest.startsWith('NEXT_REDIRECT') ||
    digest.startsWith('NEXT_HTTP_ERROR_FALLBACK;404')
  ) {
    return true;
  }

  const message = readMessage(error);
  return message === 'NEXT_NOT_FOUND' || message.startsWith('NEXT_REDIRECT');
}

/** SHA-256 over the exact source+route+message tuple that is stored. */
export function errorFingerprint(
  source: ErrorLogSource,
  route: string,
  message: string
): string {
  return createHash('sha256')
    .update(`${source}\n${route}\n${message}`)
    .digest('hex');
}

/** Builds the row shape; kept pure so every redaction/truncation is testable. */
export function buildErrorLogEntry(
  input: RequestErrorInput,
  now = new Date()
): ErrorLogEntry {
  const route = normalizeRoute(input.request.path ?? input.context?.routePath);
  const message = truncate(
    redactSensitive(readMessage(input.error)),
    MAX_MESSAGE_LENGTH
  );
  const stackTop = truncate(
    redactSensitive(readStackTop(input.error)),
    MAX_STACK_LENGTH
  );

  return {
    source: input.source,
    route,
    message,
    digest: readDigest(input.error),
    stackTop,
    fingerprint: errorFingerprint(input.source, route, message),
    count: 1,
    firstSeenAt: now,
    lastSeenAt: now,
    resolved: false,
  };
}

export type FloodGuard = (fingerprint: string, nowMs: number) => boolean;

/**
 * Per-process cap on new fingerprints. Repeats are always allowed (they only
 * increment an existing row); once the window is full, new errors are dropped
 * until it rolls over. The map is pruned on every call so a burst of unique
 * messages cannot grow it without bound.
 */
export function createFloodGuard(
  limit = FLOOD_LIMIT,
  windowMs = FLOOD_WINDOW_MS
): FloodGuard {
  const lastSeen = new Map<string, number>();
  let recent: number[] = [];

  return (fingerprint, nowMs) => {
    const cutoff = nowMs - windowMs;
    recent = recent.filter((timestamp) => timestamp > cutoff);
    for (const [key, timestamp] of lastSeen) {
      if (timestamp <= cutoff) {
        lastSeen.delete(key);
      }
    }

    if (lastSeen.has(fingerprint)) {
      lastSeen.set(fingerprint, nowMs);
      return true;
    }

    if (recent.length >= limit) {
      return false;
    }

    recent.push(nowMs);
    lastSeen.set(fingerprint, nowMs);
    return true;
  };
}

export type ErrorLogWriterOptions = {
  now?: () => Date;
  floodGuard?: FloodGuard;
  /** Disabled by unit tests that only assert the upsert shape. */
  retention?: boolean;
};

export type ErrorLogWriter = {
  capture: (input: RequestErrorInput) => Promise<boolean>;
};

/**
 * Creates a writer bound to one Prisma client (and one flood guard). The
 * default writer below reuses the app-wide client; tests pass a fake.
 */
export function createErrorLogWriter(
  db: ErrorLogDatabase,
  options: ErrorLogWriterOptions = {}
): ErrorLogWriter {
  const now = options.now ?? (() => new Date());
  const allow = options.floodGuard ?? createFloodGuard();
  const retention = options.retention ?? true;
  let lastRetentionAt = 0;
  let retentionRunning = false;

  async function prune(at: Date) {
    if (
      !retention ||
      retentionRunning ||
      at.getTime() - lastRetentionAt < RETENTION_INTERVAL_MS
    ) {
      return;
    }

    retentionRunning = true;
    lastRetentionAt = at.getTime();
    try {
      const resolvedBefore = new Date(at.getTime() - RESOLVED_RETENTION_MS);
      const unresolvedBefore = new Date(at.getTime() - UNRESOLVED_RETENTION_MS);
      const [resolved, unresolved] = await Promise.all([
        db.errorLog.findMany({
          where: { resolved: true, lastSeenAt: { lt: resolvedBefore } },
          select: { id: true },
          take: RETENTION_BATCH,
        }),
        db.errorLog.findMany({
          where: { resolved: false, lastSeenAt: { lt: unresolvedBefore } },
          select: { id: true },
          take: RETENTION_BATCH,
        }),
      ]);
      const ids = [...resolved, ...unresolved].map((row) => row.id);
      if (ids.length > 0) {
        await db.errorLog.deleteMany({ where: { id: { in: ids } } });
      }
    } catch (error) {
      console.error('[error-log] retention failed:', error);
    } finally {
      retentionRunning = false;
    }
  }

  return {
    async capture(input) {
      try {
        if (isIgnorableError(input.error)) {
          return false;
        }

        const at = now();
        const entry = buildErrorLogEntry(input, at);
        if (!allow(entry.fingerprint, at.getTime())) {
          return false;
        }

        await db.errorLog.upsert({
          where: { fingerprint: entry.fingerprint },
          create: entry,
          update: {
            count: { increment: 1 },
            lastSeenAt: at,
            digest: entry.digest,
            stackTop: entry.stackTop,
            message: entry.message,
            route: entry.route,
          },
        });

        await prune(at);
        return true;
      } catch (error) {
        console.error('[error-log] capture failed:', error);
        return false;
      }
    },
  };
}

let defaultWriter: ErrorLogWriter | undefined;

async function getDefaultWriter(): Promise<ErrorLogWriter> {
  if (!defaultWriter) {
    // Lazy so importing the pure helpers (tests, tooling) never constructs a
    // Prisma client.
    const { prisma } = await import('./index');
    defaultWriter = createErrorLogWriter(prisma);
  }
  return defaultWriter;
}

/**
 * The entry point `instrumentation.ts` calls. It never throws and never
 * returns a rejection; the hook can safely fire it without awaiting.
 */
export async function captureRequestError(
  input: RequestErrorInput,
  writer?: ErrorLogWriter
): Promise<boolean> {
  try {
    const active = writer ?? (await getDefaultWriter());
    return await active.capture(input);
  } catch (error) {
    console.error('[error-log] request capture failed:', error);
    return false;
  }
}
