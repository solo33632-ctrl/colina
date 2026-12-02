import { describe, expect, it, vi } from 'vitest';
import {
  buildErrorLogEntry,
  captureRequestError,
  createErrorLogWriter,
  createFloodGuard,
  errorFingerprint,
  isIgnorableError,
  normalizeRoute,
  redactSensitive,
  truncate,
} from '@colina/db/error-log';

const NOW = new Date('2026-12-01T10:00:00.000Z');

function errorWith(message: string, digest?: string) {
  const error = new Error(message);
  if (digest !== undefined) {
    (error as Error & { digest?: string }).digest = digest;
  }
  return error;
}

function fakeDb() {
  return {
    errorLog: {
      upsert: vi.fn().mockResolvedValue({}),
      findMany: vi.fn().mockResolvedValue([]),
      deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
    },
  };
}

describe('redaction and truncation', () => {
  it('removes email addresses, bearer headers and token-shaped text', () => {
    const input = [
      'failed for visitor@example.com',
      'Authorization: Bearer abcdefghijklmnop',
      'key sk_live_1234567890abcdef',
      'jwt eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.signature123',
      'hex 0123456789abcdef0123456789abcdef',
      'host 192.168.1.10 refused',
    ].join(' ');

    const redacted = redactSensitive(input);

    expect(redacted).not.toContain('visitor@example.com');
    expect(redacted).not.toContain('192.168.1.10');
    expect(redacted).not.toContain('abcdefghijklmnop');
    expect(redacted).not.toContain('sk_live_1234567890abcdef');
    expect(redacted).not.toContain('eyJhbGciOiJIUzI1NiJ9');
    expect(redacted).not.toContain('0123456789abcdef0123456789abcdef');
    expect(redacted).toContain('[redacted-email]');
    expect(redacted).toContain('[redacted-token]');
  });

  it('caps a long string and marks the cut', () => {
    const truncated = truncate('a'.repeat(600), 500);

    expect(truncated).toHaveLength(500);
    expect(truncated.endsWith('…')).toBe(true);
  });

  it('keeps only the path and drops query strings and fragments', () => {
    expect(normalizeRoute('/en/contact?email=a@example.com#form')).toBe(
      '/en/contact'
    );
    expect(normalizeRoute('machines/colina-pack')).toBe(
      '/machines/colina-pack'
    );
    expect(normalizeRoute(undefined)).toBe('/');
    expect(normalizeRoute('/en/users/visitor@example.com')).toBe(
      '/en/users/[redacted-email]'
    );
  });
});

describe('errorFingerprint', () => {
  it('is stable for the same source, route and message', () => {
    const first = errorFingerprint('web', '/en/contact', 'boom');
    const second = errorFingerprint('web', '/en/contact', 'boom');

    expect(first).toBe(second);
    expect(first).toMatch(/^[a-f0-9]{64}$/);
  });

  it('changes when any part of the tuple changes', () => {
    const base = errorFingerprint('web', '/en/contact', 'boom');

    expect(errorFingerprint('admin', '/en/contact', 'boom')).not.toBe(base);
    expect(errorFingerprint('web', '/ar/contact', 'boom')).not.toBe(base);
    expect(errorFingerprint('web', '/en/contact', 'bang')).not.toBe(base);
  });
});

describe('buildErrorLogEntry', () => {
  it('redacts, truncates and records only the path', () => {
    const longMessage = `visitor@example.com ${'boom '.repeat(150)}`;
    const error = errorWith(longMessage, 'digest-1');
    error.stack = Array.from(
      { length: 20 },
      (_, index) => `line ${index}`
    ).join('\n');

    const entry = buildErrorLogEntry(
      {
        source: 'web',
        error,
        request: { path: '/en/contact?email=visitor@example.com' },
      },
      NOW
    );

    expect(entry.route).toBe('/en/contact');
    expect(entry.message).toHaveLength(500);
    expect(entry.message).toContain('[redacted-email]');
    expect(entry.stackTop.split('\n')).toHaveLength(8);
    expect(entry.stackTop.endsWith('line 7')).toBe(true);
    expect(entry.digest).toBe('digest-1');
    expect(entry.firstSeenAt).toBe(NOW);
    expect(entry.lastSeenAt).toBe(NOW);
    expect(entry.count).toBe(1);
    expect(entry.resolved).toBe(false);
    expect(entry.fingerprint).toBe(
      errorFingerprint('web', '/en/contact', entry.message)
    );
  });

  it('handles a non-Error value without inventing details', () => {
    const entry = buildErrorLogEntry(
      { source: 'admin', error: 'plain failure', request: { path: '/en' } },
      NOW
    );

    expect(entry.message).toBe('plain failure');
    expect(entry.stackTop).toBe('');
    expect(entry.digest).toBeNull();
  });
});

describe('isIgnorableError', () => {
  it('ignores Next not-found and redirect control flow', () => {
    expect(
      isIgnorableError(errorWith('NEXT_NOT_FOUND', 'NEXT_NOT_FOUND'))
    ).toBe(true);
    expect(
      isIgnorableError(
        errorWith('NEXT_REDIRECT;replace;/en/login', 'NEXT_REDIRECT;replace')
      )
    ).toBe(true);
    expect(
      isIgnorableError(
        errorWith(
          'NEXT_HTTP_ERROR_FALLBACK;404',
          'NEXT_HTTP_ERROR_FALLBACK;404'
        )
      )
    ).toBe(true);
  });

  it('keeps real failures', () => {
    expect(isIgnorableError(errorWith('database is down'))).toBe(false);
  });
});

describe('createErrorLogWriter', () => {
  it('upserts one row per fingerprint and increments repeats', async () => {
    const db = fakeDb();
    const writer = createErrorLogWriter(db as never, {
      now: () => NOW,
      retention: false,
    });
    const input = {
      source: 'web' as const,
      error: errorWith('database is down'),
      request: { path: '/en/machines?page=2' },
    };

    await expect(writer.capture(input)).resolves.toBe(true);
    await expect(writer.capture(input)).resolves.toBe(true);

    expect(db.errorLog.upsert).toHaveBeenCalledTimes(2);
    const first = db.errorLog.upsert.mock.calls[0][0];
    const second = db.errorLog.upsert.mock.calls[1][0];
    expect(first.where.fingerprint).toBe(second.where.fingerprint);
    expect(first.create.route).toBe('/en/machines');
    expect(first.create.count).toBe(1);
    expect(second.update.count).toEqual({ increment: 1 });
    expect(second.update.lastSeenAt).toBe(NOW);
  });

  it('creates a new fingerprint for a different message', async () => {
    const db = fakeDb();
    const writer = createErrorLogWriter(db as never, {
      now: () => NOW,
      retention: false,
    });

    await writer.capture({
      source: 'web',
      error: errorWith('first'),
      request: { path: '/en' },
    });
    await writer.capture({
      source: 'web',
      error: errorWith('second'),
      request: { path: '/en' },
    });

    const [first, second] = db.errorLog.upsert.mock.calls;
    expect(first[0].where.fingerprint).not.toBe(second[0].where.fingerprint);
  });

  it('drops new fingerprints beyond the flood limit but keeps repeats', async () => {
    const db = fakeDb();
    const writer = createErrorLogWriter(db as never, {
      now: () => NOW,
      retention: false,
      floodGuard: createFloodGuard(2, 60_000),
    });

    const capture = (message: string) =>
      writer.capture({
        source: 'web',
        error: errorWith(message),
        request: { path: '/en' },
      });

    await expect(capture('one')).resolves.toBe(true);
    await expect(capture('two')).resolves.toBe(true);
    await expect(capture('three')).resolves.toBe(false);
    await expect(capture('one')).resolves.toBe(true);

    expect(db.errorLog.upsert).toHaveBeenCalledTimes(3);
  });

  it('never throws when the database write fails', async () => {
    const db = fakeDb();
    db.errorLog.upsert.mockRejectedValue(new Error('connection refused'));
    const writer = createErrorLogWriter(db as never, {
      now: () => NOW,
      retention: false,
    });

    await expect(
      writer.capture({
        source: 'admin',
        error: errorWith('boom'),
        request: { path: '/en/errors' },
      })
    ).resolves.toBe(false);
  });

  it('does not write not-found or redirect control flow', async () => {
    const db = fakeDb();
    const writer = createErrorLogWriter(db as never, {
      now: () => NOW,
      retention: false,
    });

    await expect(
      writer.capture({
        source: 'web',
        error: errorWith('NEXT_NOT_FOUND', 'NEXT_NOT_FOUND'),
        request: { path: '/en/missing' },
      })
    ).resolves.toBe(false);

    expect(db.errorLog.upsert).not.toHaveBeenCalled();
  });

  it('prunes a bounded batch of expired rows opportunistically', async () => {
    const db = fakeDb();
    db.errorLog.findMany
      .mockResolvedValueOnce([{ id: 'old-resolved' }])
      .mockResolvedValueOnce([{ id: 'old-unresolved' }]);
    const writer = createErrorLogWriter(db as never, {
      now: () => NOW,
      retention: true,
    });

    await expect(
      writer.capture({
        source: 'web',
        error: errorWith('boom'),
        request: { path: '/en' },
      })
    ).resolves.toBe(true);

    expect(db.errorLog.findMany).toHaveBeenCalledTimes(2);
    expect(db.errorLog.deleteMany).toHaveBeenCalledWith({
      where: { id: { in: ['old-resolved', 'old-unresolved'] } },
    });
  });

  it('is safe to call through the exported fire-and-forget entry point', async () => {
    const failingWriter = {
      capture: vi.fn().mockRejectedValue(new Error('writer exploded')),
    };

    await expect(
      captureRequestError(
        {
          source: 'web',
          error: errorWith('boom'),
          request: { path: '/en' },
        },
        failingWriter
      )
    ).resolves.toBe(false);
  });
});
