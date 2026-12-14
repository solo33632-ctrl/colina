import { test, expect } from '@playwright/test';
import {
  ADMIN_URL,
  ADMIN_PASSWORD,
  ADMIN_EMAIL,
  copyFor,
  loginState,
} from './admin-session';
import { waitForHydration } from './admin-form';

const en = copyFor('en');

test.describe('admin login', () => {
  test('an unauthenticated page request redirects to the English login', async ({
    page,
  }) => {
    // proxy.ts composes locale prefixing with the session gate. The session
    // gate first follows the requested locale; the auth-page redirect then
    // lands on /en while the callbackUrl keeps the original destination.
    for (const locale of ['en', 'ar'] as const) {
      await page.goto(`${ADMIN_URL}/${locale}/categories`);
      await expect(page).toHaveURL(
        `${ADMIN_URL}/en/login?callbackUrl=${encodeURIComponent(`/${locale}/categories`)}`
      );
      await expect(
        page.getByRole('button', { name: en.submit, exact: true })
      ).toBeVisible();
    }
  });

  test('invalid credentials stay on /en/login with a generic error', async ({
    page,
  }) => {
    await page.goto(`${ADMIN_URL}/en/login`);
    await waitForHydration(page);
    await page.getByLabel(en.email, { exact: true }).fill('admin@example.com');
    await page
      .getByLabel(en.password, { exact: true })
      .fill('definitely-wrong-password');
    await page.getByRole('button', { name: en.submit, exact: true }).click();
    await expect(page.getByText(en.invalid, { exact: true })).toBeVisible();
    await expect(page).toHaveURL(new RegExp('/en/login$'));
  });

  test('valid credentials reach the English dashboard', async ({ browser }) => {
    test.skip(!ADMIN_PASSWORD, 'ADMIN_PASSWORD env is required');
    // Sign in once through the form and hand back the session, so the login
    // rate limit (10 per 15 min per IP) is not spent per test. `fresh` keeps
    // this test exercising the real form even though the run-wide session
    // cache already holds a session for this account.
    const state = await loginState(browser, en, ADMIN_EMAIL, ADMIN_PASSWORD, {
      fresh: true,
    });
    const context = await browser.newContext({ storageState: state });
    const page = await context.newPage();
    await page.goto(`${ADMIN_URL}/en`);
    // Stage 6b: the landing page is now a real dashboard whose h1 is the
    // greeting; the KPI card proves the dashboard itself rendered.
    await expect(
      page.getByRole('heading', { level: 1, name: /^Welcome back, / })
    ).toBeVisible();
    await expect(page.getByTestId('dashboard-kpi-requests')).toBeVisible();
    await expect(page).toHaveURL(`${ADMIN_URL}/en`);
    await context.close();
  });

  test('Arabic auth URLs redirect to English and keep the query string', async ({
    page,
  }) => {
    for (const target of [
      {
        from: '/ar/login?callbackUrl=%2Far%2Fmachines',
        to: '/en/login?callbackUrl=%2Far%2Fmachines',
      },
      {
        from: '/ar/forgot-password?source=admin-login',
        to: '/en/forgot-password?source=admin-login',
      },
      {
        from: '/ar/reset-password?token=admin-login-token',
        to: '/en/reset-password?token=admin-login-token',
      },
    ] as const) {
      await page.goto(`${ADMIN_URL}${target.from}`);
      await expect(page).toHaveURL(`${ADMIN_URL}${target.to}`);
      await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    }
  });

  test('the document direction and robots meta are set on the English login', async ({
    page,
  }) => {
    await page.goto(`${ADMIN_URL}/en/login`);
    const html = page.locator('html');
    await expect(html).toHaveAttribute('dir', 'ltr');
    await expect(html).toHaveAttribute('lang', 'en');
    // agent.md: the admin must never be crawlable.
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
      'content',
      /noindex/
    );
  });

  test('the NextAuth API is reachable without a locale prefix or a session', async ({
    request,
  }) => {
    // proxy.ts excludes /api/auth from both the locale middleware and the
    // session gate; if the matcher regressed, sign-in would break entirely.
    for (const path of [
      '/api/auth/providers',
      '/api/auth/session',
      '/api/auth/csrf',
    ]) {
      const res = await request.get(`${ADMIN_URL}${path}`);
      expect(res.status(), `${path} should be reachable`).toBe(200);
    }
  });

  test('an unprefixed request ends on the English login', async ({ page }) => {
    // next-intl negotiates a locale prefix first (cookie, accept-language,
    // then the Arabic default); the auth-page redirect then lands on /en.
    await page.goto(`${ADMIN_URL}/login`);
    await expect(page).toHaveURL(`${ADMIN_URL}/en/login`);
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  });

  test('the language switcher keeps the visitor on the same section', async ({
    browser,
  }) => {
    test.skip(!ADMIN_PASSWORD, 'ADMIN_PASSWORD env is required');
    const state = await loginState(browser, en, ADMIN_EMAIL, ADMIN_PASSWORD);
    const context = await browser.newContext({ storageState: state });
    const page = await context.newPage();
    await page.goto(`${ADMIN_URL}/en/machines`);
    // The visible "Language:" prefix is gone; the button keeps an accessible
    // name that names both the control and the target language.
    const switcher = page.locator('header').getByRole('button', {
      name: 'Language: العربية',
      exact: true,
    });
    await expect(switcher).toBeVisible();
    await expect(switcher).toHaveAttribute('aria-label', 'Language: العربية');
    await expect(
      page.locator('header').getByText('Language:', { exact: true })
    ).toHaveCount(0);
    await switcher.click();
    await page.waitForURL(/\/ar\/machines$/, { timeout: 15_000 });
    // Same section, other language.
    expect(new URL(page.url()).pathname).toBe('/ar/machines');
    await context.close();
  });
});
