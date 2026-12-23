import { test, expect } from '@playwright/test';
import { DATABASE_URL, runInDbValue } from './db-fixture';

const WEB_URL = process.env.WEB_URL ?? 'http://localhost:3000';
const BASE = WEB_URL.replace(/\/+$/, '');

// Every path carries the stage tag, so any accidental ErrorLog row is easy to
// identify during cleanup. These are deliberately missing rows: no fixtures are
// created, the test only reads the public site and the ErrorLog count.
const ROUTES = [
  '/categories/st-7a2-missing-category',
  '/machines/st-7a2-missing-machine',
  '/maintenance/st-7a2-missing-line',
  '/maintenance/st-7a2-missing-line/st-7a2-missing-id',
  '/nope',
] as const;

const COPY = {
  en: {
    lang: 'en',
    dir: 'ltr',
    heading: 'Page not found',
    description:
      'The page you are looking for does not exist or has moved.',
    links: [
      ['Back to home', '/en'],
      ['Browse products', '/en/categories'],
      ['Contact us', '/en/contact'],
    ],
  },
  ar: {
    lang: 'ar',
    dir: 'rtl',
    heading: 'الصفحة غير موجودة',
    description: 'الصفحة التي تبحث عنها غير موجودة أو تم نقلها.',
    links: [
      ['العودة إلى الرئيسية', '/ar'],
      ['تصفح المنتجات', '/ar/categories'],
      ['تواصل معنا', '/ar/contact'],
    ],
  },
} as const;

type Locale = keyof typeof COPY;

function errorLogTotals(): { rows: number; captures: number } {
  const totals = runInDbValue<{ rows: number; captures: number }>(`
    const [rows, aggregate] = await Promise.all([
      prisma.errorLog.count(),
      prisma.errorLog.aggregate({ _sum: { count: true } }),
    ]);
    return { rows, captures: aggregate._sum.count ?? 0 };
  `);
  expect(totals, 'ErrorLog count query returned no value').not.toBeNull();
  return totals as { rows: number; captures: number };
}

test.skip(!DATABASE_URL, 'DATABASE_URL is required for the ErrorLog check');

test.describe('public 404 responses', () => {
  for (const locale of Object.keys(COPY) as Locale[]) {
    test(`localized 404 for every unmatched route without ErrorLog rows (${locale})`, async ({
      page,
    }) => {
      const copy = COPY[locale];

      for (const route of ROUTES) {
        const path = `/${locale}${route}`;
        const before = errorLogTotals();

        const response = await page.goto(`${BASE}${path}`, {
          waitUntil: 'networkidle',
        });
        expect(response?.status(), path).toBe(404);

        const html = page.locator('html');
        await expect(html, path).toHaveAttribute('lang', copy.lang);
        await expect(html, path).toHaveAttribute('dir', copy.dir);

        await expect(
          page.getByRole('heading', { level: 1, name: copy.heading }),
          path
        ).toBeVisible();
        await expect(page.locator('main#main-content'), path).toBeVisible();
        await expect(page.getByText(copy.description), path).toBeVisible();
        await expect(
          page.locator('meta[name="robots"]').first(),
          path
        ).toHaveAttribute('content', /noindex/);

        for (const [label, href] of copy.links) {
          await expect(
            page.getByRole('link', { name: label, exact: true }),
            path
          ).toHaveAttribute('href', href);
        }

        // Instrumentation records errors fire-and-forget; give any stray write
        // time to land before asserting the database stayed untouched.
        await page.waitForTimeout(400);
        expect(errorLogTotals(), `ErrorLog changed after ${path}`).toEqual(
          before
        );
      }
    });
  }

  test('a locale-less unknown URL redirects to a localized 404 without an ErrorLog row', async ({
    page,
    request,
  }) => {
    const before = errorLogTotals();

    // No language hint: next-intl's middleware uses the default locale (ar).
    const defaultRedirect = await request.get(`${BASE}/nope`, {
      maxRedirects: 0,
    });
    expect(defaultRedirect.status()).toBe(307);
    expect(defaultRedirect.headers()['location']).toBe('/ar/nope');

    const response = await page.goto(`${BASE}/nope`, {
      waitUntil: 'networkidle',
    });
    expect(response?.status()).toBe(404);
    const match = /^\/(ar|en)\/nope$/.exec(new URL(page.url()).pathname);
    expect(match, page.url()).not.toBeNull();
    const detected = match![1] as Locale;
    const copy = COPY[detected];

    const html = page.locator('html');
    await expect(html).toHaveAttribute('lang', copy.lang);
    await expect(html).toHaveAttribute('dir', copy.dir);
    await expect(
      page.getByRole('heading', { level: 1, name: copy.heading })
    ).toBeVisible();
    await expect(page.locator('main#main-content')).toBeVisible();
    await expect(
      page.locator('meta[name="robots"]').first()
    ).toHaveAttribute('content', /noindex/);

    await page.waitForTimeout(400);
    expect(errorLogTotals()).toEqual(before);
  });
});
