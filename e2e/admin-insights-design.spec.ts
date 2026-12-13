import AxeBuilder from '@axe-core/playwright';
import { test, expect, type Browser, type Page } from '@playwright/test';
import type { StorageState } from '@playwright/test';
import {
  ADMIN_EMAIL,
  ADMIN_PASSWORD,
  ADMIN_URL,
  copyFor,
  loginState,
} from './admin-session';
import {
  cleanupFixtures,
  createCategory,
  createMachine,
  createMaintenanceCategory,
  createSecurityEvents,
  deleteAllSecurityEvents,
  deleteSecurityEventsByTag,
  resetPageViewDaily,
  restoreSecurityEvents,
  runInDb,
  snapshotAllSecurityEvents,
  type SecurityEventRowSnapshot,
} from './db-fixture';

const TAG = 'st-6c';
const STAMP = `${TAG}-${Date.now().toString(36)}`;
const DAY_MS = 24 * 60 * 60 * 1000;

const MACHINE_SLUG = `${STAMP}-machine`;
const CATEGORY_SLUG = `${STAMP}-category`;
const MAINTENANCE_SLUG = `${STAMP}-line`;
const REQUEST_ID = 'cmv7304c80002qn42zh5jj2u0';

const MACHINE_PATH = `/machines/${MACHINE_SLUG}`;
const CATEGORY_PATH = `/categories/${CATEGORY_SLUG}`;
const MAINTENANCE_REQUEST_PATH = `/maintenance/${MAINTENANCE_SLUG}/${REQUEST_ID}`;

const MACHINE_EN = `Pack S ${STAMP}`;
const MACHINE_AR = `آلة التغليف ${STAMP}`;
const CATEGORY_EN = `Lines ${STAMP}`;
const CATEGORY_AR = `خطوط الإنتاج ${STAMP}`;
const MAINTENANCE_EN = `Line ${STAMP}`;
const MAINTENANCE_AR = `خط الصيانة ${STAMP}`;

const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag22aa'] as const;

type PageViewSeed = {
  dayOffset: number;
  path: string;
  locale: 'ar' | 'en';
  count: number;
};

function fixtureDay(offset: number): string {
  const now = new Date();
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return new Date(today + offset * DAY_MS).toISOString().slice(0, 10);
}

function seedPageViews(rows: PageViewSeed[]) {
  const data = rows.map((row) => ({
    date: `${fixtureDay(row.dayOffset)}T00:00:00.000Z`,
    path: row.path,
    locale: row.locale,
    count: row.count,
  }));
  runInDb(`
    const rows = ${JSON.stringify(data)};
    await prisma.pageViewDaily.createMany({
      data: rows.map((row) => ({ ...row, date: new Date(row.date) })),
    });
  `);
}

function fixtureTimestamp(offset: number, hour = 12): string {
  return `${fixtureDay(offset)}T${String(hour).padStart(2, '0')}:00:00.000Z`;
}

// 110 current views over 13 paths (so "Show more" has something to reveal)
// and 700 in the final day of the previous window (so the shared scale is more
// than 5× the current one and the note appears).
const CURRENT_VIEWS: PageViewSeed[] = [
  { dayOffset: 0, path: '/', locale: 'en', count: 20 },
  { dayOffset: 0, path: '/', locale: 'ar', count: 10 },
  { dayOffset: 0, path: MACHINE_PATH, locale: 'en', count: 30 },
  { dayOffset: 0, path: CATEGORY_PATH, locale: 'ar', count: 10 },
  { dayOffset: 0, path: MAINTENANCE_REQUEST_PATH, locale: 'en', count: 8 },
  { dayOffset: -1, path: '/maintenance', locale: 'en', count: 5 },
  { dayOffset: -1, path: '/about', locale: 'en', count: 5 },
  { dayOffset: -1, path: '/contact', locale: 'en', count: 4 },
  { dayOffset: -1, path: '/privacy', locale: 'en', count: 4 },
  { dayOffset: -2, path: '/services', locale: 'en', count: 4 },
  { dayOffset: -2, path: '/partners', locale: 'en', count: 3 },
  { dayOffset: -2, path: '/agents', locale: 'ar', count: 2 },
  { dayOffset: -2, path: `/unknown/${STAMP}-page`, locale: 'en', count: 2 },
  { dayOffset: -2, path: `/unknown/${STAMP}-other`, locale: 'en', count: 3 },
];

const PREVIOUS_VIEWS: PageViewSeed[] = [
  { dayOffset: -7, path: '/', locale: 'en', count: 700 },
];

let session: StorageState | null = null;
let originalSecurity: SecurityEventRowSnapshot[] = [];

function seedFixtures() {
  cleanupFixtures(TAG);
  deleteSecurityEventsByTag(TAG);
  createCategory({
    slug: CATEGORY_SLUG,
    nameEn: CATEGORY_EN,
    nameAr: CATEGORY_AR,
  });
  createMachine({
    slug: MACHINE_SLUG,
    nameEn: MACHINE_EN,
    nameAr: MACHINE_AR,
    shortDescriptionEn: 'Insights design fixture machine.',
    shortDescriptionAr: 'آلة اختبار تصميم الرؤى.',
    categorySlug: CATEGORY_SLUG,
  });
  createMaintenanceCategory({
    slug: MAINTENANCE_SLUG,
    nameEn: MAINTENANCE_EN,
    nameAr: MAINTENANCE_AR,
  });
}

function seedSecurityEvents() {
  createSecurityEvents(
    [
      {
        type: 'LOGIN_FAILED',
        source: 'admin-login',
        ip: '203.0.113.9',
        detail: `${TAG} remote login`,
        createdAt: fixtureTimestamp(-1, 20),
      },
      {
        type: 'RATE_LIMITED',
        source: 'contact',
        ip: '::1',
        detail: `${TAG} loopback rate limit`,
        createdAt: fixtureTimestamp(-1, 21),
      },
      {
        type: 'HONEYPOT_CAUGHT',
        source: 'maintenance-request',
        ip: '127.0.0.1',
        detail: `${TAG} loopback honeypot`,
        createdAt: fixtureTimestamp(-1, 22),
      },
    ],
    TAG
  );
}

async function signedInPage(browser: Browser) {
  if (!session) {
    throw new Error('The admin session was not created');
  }
  const context = await browser.newContext({
    storageState: session,
    viewport: { width: 1280, height: 900 },
  });
  return { context, page: await context.newPage() };
}

async function focusChart(
  page: Page,
  figureTestId: string,
  tooltipTestId: string
) {
  const svg = page.getByTestId(figureTestId).locator('svg[role="img"]');
  await expect(async () => {
    await svg.focus();
    await expect(page.getByTestId(tooltipTestId)).toBeVisible({
      timeout: 1000,
    });
  }).toPass({ timeout: 15_000 });
}

test.describe('admin insights design', () => {
  test.skip(!ADMIN_PASSWORD, 'ADMIN_PASSWORD env is required');
  test.skip(!process.env.DATABASE_URL, 'DATABASE_URL is required');

  test.beforeAll(async ({ browser }) => {
    if (!ADMIN_PASSWORD || !process.env.DATABASE_URL) {
      return;
    }
    resetPageViewDaily();
    seedFixtures();
    seedPageViews([...CURRENT_VIEWS, ...PREVIOUS_VIEWS]);
    // Earlier specs leave security rows behind. Snapshot them before adding
    // fixtures, clear the table so counts are exact, then seed.
    originalSecurity = snapshotAllSecurityEvents();
    deleteAllSecurityEvents();
    seedSecurityEvents();
    session = await loginState(
      browser,
      copyFor('en'),
      ADMIN_EMAIL,
      ADMIN_PASSWORD
    );
  });

  test.afterAll(() => {
    if (!process.env.DATABASE_URL) {
      return;
    }
    deleteSecurityEventsByTag(TAG);
    deleteAllSecurityEvents();
    restoreSecurityEvents(originalSecurity);
    resetPageViewDaily();
    cleanupFixtures(TAG);
  });

  test('shows KPI values, delta pills, friendly page names and an expandable ranking', async ({
    browser,
  }) => {
    const { context, page } = await signedInPage(browser);

    for (const locale of ['en', 'ar'] as const) {
      await page.goto(`${ADMIN_URL}/${locale}/insights?range=7`);
      const ar = locale === 'ar';

      await expect(page.getByTestId('insights-total-views-value')).toHaveText(
        '110'
      );
      await expect(
        page.getByTestId('insights-total-views-detail')
      ).toContainText(ar ? 'انخفاض' : 'Down');
      await expect(
        page.getByTestId('insights-total-views-detail')
      ).toContainText('84');
      await expect(
        page.getByTestId('insights-average-per-day-value')
      ).toHaveText('15.7');

      const languageSplit = page.getByTestId('insights-locale-split-value');
      await expect(languageSplit).toContainText(ar ? 'العربية' : 'Arabic');
      await expect(languageSplit).toContainText(ar ? 'الإنجليزية' : 'English');
      await expect(languageSplit).toContainText('22');
      await expect(languageSplit).toContainText('88');

      // Friendly names for the machine, category and maintenance request; the
      // request's cuid-like id must never become the title.
      const machineRow = page
        .getByTestId('insights-top-page')
        .filter({ hasText: MACHINE_PATH });
      await expect(machineRow.locator('p').first()).toContainText(
        ar ? MACHINE_AR : MACHINE_EN
      );

      const categoryRow = page
        .getByTestId('insights-top-page')
        .filter({ hasText: CATEGORY_PATH });
      await expect(categoryRow.locator('p').first()).toContainText(
        ar ? CATEGORY_AR : CATEGORY_EN
      );

      const requestRow = page
        .getByTestId('insights-top-page')
        .filter({ hasText: MAINTENANCE_REQUEST_PATH });
      const requestTitle = requestRow.locator('p').first();
      await expect(requestTitle).toContainText(
        ar ? MAINTENANCE_AR : MAINTENANCE_EN
      );
      await expect(requestTitle).not.toContainText(REQUEST_ID);

      // Ten rows are visible; the rest are already loaded and revealed by the
      // client-side control without a second query.
      const rows = page.getByTestId('insights-top-page');
      await expect(rows).toHaveCount(10);
      const more = page.getByTestId('insights-top-pages-more');
      await expect(more).toHaveText(ar ? 'عرض المزيد' : 'Show more');
      await more.click();
      await expect(rows).toHaveCount(13);
      await expect(more).toHaveText(ar ? 'عرض أقل' : 'Show less');

      // The previous window is more than five times the current one: the
      // shared scale stays, the note explains it, and the current line still
      // has real height rather than sitting flat on the baseline.
      await expect(
        page.getByText(
          ar ? 'الفترة السابقة أعلى بكثير' : 'Previous period is much higher'
        )
      ).toBeVisible();
      const currentLine = page
        .getByTestId('insights-traffic-chart')
        .locator('path.stroke-chart-brand-line');
      const lineBox = await currentLine.boundingBox();
      expect(lineBox, `${locale}: current line exists`).not.toBeNull();
      expect(
        lineBox!.height,
        `${locale}: current line is visible on the shared scale`
      ).toBeGreaterThan(1);

      // Tooltip on keyboard focus shows the selected and previous values.
      await focusChart(
        page,
        'insights-traffic-chart',
        'insights-traffic-tooltip'
      );
      const tooltip = page.getByTestId('insights-traffic-tooltip');
      await expect(tooltip).toContainText('78');
      await expect(tooltip).toContainText('700');
    }

    await context.close();
  });

  test('caps a single-day security bar, aligns the table and labels loopback sources Local', async ({
    browser,
  }) => {
    const { context, page } = await signedInPage(browser);

    for (const locale of ['en', 'ar'] as const) {
      await page.goto(`${ADMIN_URL}/${locale}/insights?range=7`);
      const ar = locale === 'ar';

      await expect(
        page.getByTestId('insights-security-total-value')
      ).toHaveText('3');
      await expect(
        page.getByTestId('insights-security-rate-limited-value')
      ).toHaveText('1');

      const chart = page.getByTestId('insights-security-chart');
      await expect(chart).toBeVisible();
      const bars = await chart
        .locator('svg[role="img"] g rect')
        .evaluateAll((elements) =>
          elements.map((element) => ({
            x: Number(element.getAttribute('x')),
            width: Number(element.getAttribute('width')),
            height: Number(element.getAttribute('height')),
          }))
        );
      expect(bars.length, `${locale}: three stacked segments`).toBe(3);
      for (const bar of bars) {
        expect(bar.width, `${locale}: capped bar width`).toBeLessThanOrEqual(
          28
        );
        expect(bar.width).toBeGreaterThan(0);
        expect(bar.height).toBeGreaterThan(0);
      }
      // One day only: all segments share the same slot, so the column is a
      // single centred 28px bar rather than a full-width block.
      expect(new Set(bars.map((bar) => bar.x)).size).toBe(1);

      await focusChart(
        page,
        'insights-security-chart',
        'insights-security-tooltip'
      );
      const tooltip = page.getByTestId('insights-security-tooltip');
      await expect(tooltip).toContainText(
        ar ? 'محاولات دخول فاشلة' : 'Failed logins'
      );
      await expect(tooltip).toContainText(
        ar ? 'تجاوز الحد المسموح' : 'Rate limited'
      );
      await expect(tooltip).toContainText(
        ar ? 'ضبط حقل الفخ' : 'Honeypot caught'
      );

      // Filter chips carry the unfiltered counts.
      const filter = page.getByTestId('insights-security-filter');
      await expect(filter).toContainText(ar ? 'كل الأنواع' : 'All types');
      await expect(filter).toContainText('3');

      // Headers and cells start at the same x in both directions.
      const table = page.getByTestId('insights-security-events-table');
      const headers = table.locator('thead th');
      const firstRow = table.locator('tbody tr').first().locator('td');
      await expect(headers).toHaveCount(4);
      await expect(firstRow).toHaveCount(4);
      for (let index = 0; index < 4; index += 1) {
        const [headerBox, cellBox] = await Promise.all([
          headers.nth(index).boundingBox(),
          firstRow.nth(index).boundingBox(),
        ]);
        expect(headerBox, `${locale}: header ${index}`).not.toBeNull();
        expect(cellBox, `${locale}: cell ${index}`).not.toBeNull();
        expect(
          Math.abs(headerBox!.x - cellBox!.x),
          `${locale}: header ${index} aligns with its cell`
        ).toBeLessThanOrEqual(1);
      }

      // Loopback/unspecified masks never reach the page as addresses; both
      // records read "Local". The remote mask stays masked as before.
      await expect(table).toContainText(ar ? 'محلي' : 'Local');
      await expect(table).not.toContainText('127.0.0.x');
      await expect(table).not.toContainText('0:0:0…');
      await expect(table).toContainText('203.0.113.x');

      // The same ranked list as Top pages keeps the targets readable. With one
      // event each, ties are broken by target name, so admin-login leads.
      const targets = page.getByTestId('insights-security-target');
      await expect(targets).toHaveCount(3);
      await expect(targets.first()).toContainText('admin-login');
    }

    await context.close();
  });

  test('renders one h1, correct direction, no overflow and no serious axe findings', async ({
    browser,
  }) => {
    const { context, page } = await signedInPage(browser);

    for (const width of [1280, 768, 390]) {
      await page.setViewportSize({ width, height: 900 });
      for (const locale of ['en', 'ar'] as const) {
        await page.goto(`${ADMIN_URL}/${locale}/insights?range=7`);
        const label = `${locale} ${width}`;

        await expect(page.locator('html')).toHaveAttribute(
          'dir',
          locale === 'ar' ? 'rtl' : 'ltr'
        );

        const main = page.locator('main#main-content');
        await expect(main.locator('h1')).toHaveCount(1);
        const levels = await main
          .locator('h1, h2, h3')
          .evaluateAll((elements) =>
            elements.map((element) => Number(element.tagName.slice(1)))
          );
        expect(levels[0], `${label}: page starts with h1`).toBe(1);
        for (let index = 1; index < levels.length; index += 1) {
          expect(
            levels[index] - levels[index - 1],
            `${label}: heading order is not skipped`
          ).toBeLessThanOrEqual(1);
        }

        const overflow = await page.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          clientWidth: document.documentElement.clientWidth,
        }));
        expect(
          overflow.scrollWidth,
          `${label}: no horizontal overflow`
        ).toBeLessThanOrEqual(overflow.clientWidth);
      }
    }

    // Axe at a desktop width for both locales and at 390px in Arabic.
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 900 });
      for (const locale of width === 390
        ? (['ar'] as const)
        : (['en', 'ar'] as const)) {
        await page.goto(`${ADMIN_URL}/${locale}/insights?range=7`);
        const results = await new AxeBuilder({ page })
          .withTags([...AXE_TAGS])
          .analyze();
        const blocking = results.violations
          .filter(
            (violation) =>
              violation.impact === 'serious' || violation.impact === 'critical'
          )
          .map((violation) => ({
            id: violation.id,
            impact: violation.impact,
            targets: violation.nodes.map((node) => node.target),
          }));
        expect(
          blocking,
          `${locale} ${width}: serious or critical axe violations`
        ).toEqual([]);
      }
    }

    await context.close();
  });

  test('zero security events keep a Latin 0 on a neutral card with a green check', async ({
    browser,
  }) => {
    deleteAllSecurityEvents();
    const { context, page } = await signedInPage(browser);

    for (const locale of ['en', 'ar'] as const) {
      await page.goto(`${ADMIN_URL}/${locale}/insights?range=7`);
      const ar = locale === 'ar';

      const total = page.getByTestId('insights-security-total');
      await expect(total).toHaveAttribute('data-tone', 'neutral');
      await expect(total).not.toHaveClass(/amber|red/);
      await expect(
        page.getByTestId('insights-security-total-value')
      ).toHaveText('0');
      await expect(
        page.getByTestId('insights-security-total-detail')
      ).toHaveText(
        ar ? 'لا تغيير مقارنة بالفترة السابقة' : 'No change vs previous period'
      );
      await expect(total).toContainText(ar ? 'لا توجد أحداث' : 'No events');
      await expect(total.locator('svg')).toHaveCount(1);

      for (const id of ['login-failed', 'rate-limited', 'honeypot-caught']) {
        await expect(
          page.getByTestId(`insights-security-${id}`)
        ).toHaveAttribute('data-tone', 'neutral');
        await expect(
          page.getByTestId(`insights-security-${id}-value`)
        ).toHaveText('0');
      }

      await expect(
        page.getByTestId('insights-security-all-clear')
      ).toBeVisible();
      await expect(page.getByTestId('insights-security-chart')).toHaveCount(0);
      await expect(page.getByTestId('insights-security-filter')).toHaveCount(0);
    }

    await context.close();
  });

  test('serves the admin favicon instead of a 404', async ({ request }) => {
    const response = await request.get(`${ADMIN_URL}/favicon.ico`);
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toContain('image');
  });
});
