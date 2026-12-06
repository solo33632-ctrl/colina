import type { Browser } from '@playwright/test';
import type { StorageState } from '@playwright/test';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DATABASE_URL, resetRateLimitBuckets } from './db-fixture';
import { waitForHydration } from './admin-form';

export const ADMIN_URL = process.env.ADMIN_URL ?? 'http://localhost:3001';
export const ADMIN_EMAIL = process.env.ADMIN_EMAIL ?? 'admin@example.com';
export const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ?? '';

// The admin's login endpoint allows 10 attempts per 15 minutes per IP
// (Phase 13, credential-stuffing defense). Signing in inside every test
// would spend that budget on the suite itself and make a second run fail
// for reasons that have nothing to do with the code under test. So the
// login form is exercised explicitly where it is the subject, and
// everywhere else a session is established once and reused via
// storageState.
export const LOCALES = [
  {
    id: 'en',
    email: 'Email',
    password: 'Password',
    submit: 'Log in',
    invalid: 'Invalid email or password.',
    brand: 'Colina Admin',
    audit: 'Audit log',
    denied: 'Not authorized',
  },
  {
    id: 'ar',
    email: 'البريد الإلكتروني',
    password: 'كلمة المرور',
    submit: 'تسجيل الدخول',
    invalid: 'البريد الإلكتروني أو كلمة المرور غير صحيحة.',
    brand: 'لوحة تحكم كولينا',
    audit: 'سجل التدقيق',
    denied: 'غير مصرّح',
  },
] as const;

export type AdminLocaleCopy = (typeof LOCALES)[number];

export function copyFor(locale: string): AdminLocaleCopy {
  const found = LOCALES.find((entry) => entry.id === locale);
  if (!found) {
    throw new Error(`No admin copy configured for locale "${locale}"`);
  }
  return found;
}

// One sign-in per (locale, account) for the whole run, memoised: the
// specs share sessions through this and several of them want the same
// one, and the login endpoint only allows 10 attempts per 15 minutes.
//
// The memo lives on disk, not only in a module-level Map: Playwright gives
// each spec file its own module instance, so a Map alone still signs in
// once per file and the 10-attempt budget runs out partway through the
// suite. The directory is keyed by the Playwright runner pid, so every
// file in one run shares it and the next run starts clean.
const sessions = new Map<string, StorageState>();
const SESSION_DIR = join(tmpdir(), `colina-admin-sessions-${process.ppid}`);

// The limiter is durable now (Stage 2c), so a previous run could leave the
// login bucket exhausted before this run signs anyone in. Clear it from the
// first loginState() call of the run; the marker file is shared by every
// spec worker (SESSION_DIR is keyed by the Playwright runner pid), so this
// costs one reset per run rather than one per spec file.
let bucketsResetThisProcess = false;
function resetBucketsOncePerRun() {
  if (bucketsResetThisProcess) return;
  bucketsResetThisProcess = true;
  if (!DATABASE_URL) {
    return;
  }
  const marker = join(SESSION_DIR, 'rate-limit-buckets-reset');
  if (existsSync(marker)) {
    return;
  }
  resetRateLimitBuckets();
  mkdirSync(SESSION_DIR, { recursive: true });
  writeFileSync(marker, new Date().toISOString());
}

function sessionFile(localeId: string, email: string) {
  const safeEmail = email.replace(/[^a-zA-Z0-9@._-]/g, '_');
  return join(SESSION_DIR, `${localeId}-${safeEmail}.json`);
}

/** Signs in through the real login form and returns the session state. */
export async function loginState(
  browser: Browser,
  locale: AdminLocaleCopy,
  email: string,
  password: string,
  options: { fresh?: boolean } = {}
) {
  resetBucketsOncePerRun();
  const key = `${locale.id}:${email}`;
  const file = sessionFile(locale.id, email);
  if (!options.fresh) {
    const cached = sessions.get(key);
    if (cached) {
      return cached;
    }
    if (existsSync(file)) {
      const state = JSON.parse(readFileSync(file, 'utf8')) as StorageState;
      sessions.set(key, state);
      return state;
    }
  }
  const context = await browser.newContext();
  const page = await context.newPage();
  try {
    // The three public auth screens are English-only (Stage 5b2), so the
    // form is always filled in English. The resulting session cookie is not
    // locale-scoped; after sign-in we move to the locale whose UI the caller
    // wants to test.
    const formCopy = copyFor('en');
    await page.goto(`${ADMIN_URL}/en/login`);
    await waitForHydration(page);
    await page.getByLabel(formCopy.email).fill(email);
    await page.getByLabel(formCopy.password, { exact: true }).fill(password);
    await page.getByRole('button', { name: formCopy.submit }).click();
    // A super admin lands on the dashboard; Stage 4a redirects an editor to
    // the machines list. Accept either final URL, but never the login page.
    await page.waitForURL(/\/en(?:\/machines)?$/, { timeout: 20_000 });
    if (locale.id !== 'en') {
      await page.goto(`${ADMIN_URL}/${locale.id}`);
      await page.waitForURL(new RegExp(`/${locale.id}(?:/machines)?$`), {
        timeout: 20_000,
      });
    }
    const state = await context.storageState();
    sessions.set(key, state);
    mkdirSync(SESSION_DIR, { recursive: true });
    writeFileSync(file, JSON.stringify(state));
    return state;
  } finally {
    await context.close();
  }
}
