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
import { EDITOR, ensureEditor, removeEditor } from './admin-editor';
import {
  cleanupFixtures,
  createCategory,
  createContactLeads,
  createMachine,
  createMaintenanceLeads,
  deleteLeadsByTag,
  photoOf,
  resetPageViewDaily,
  runInDb,
  runInDbValue,
} from './db-fixture';

// Stage 6b: the redesigned dashboard, exercised against the real read path.
//
// The lead tables are snapshotted and emptied so the KPI, breakdown and latest
// list have exact denominators; every fixture carries TAG and the snapshot is
// restored in afterAll. Page views are disposable test data (the Insights spec
// resets them the same way), so they are reset to make the traffic numbers and
// the machine ranking deterministic.
const TAG = 'st-6b';
const STAMP = `${TAG}-${Date.now().toString(36)}`;
const DAY_MS = 24 * 60 * 60 * 1000;

const CATEGORY_A = `${STAMP}-cat-a`;
const CATEGORY_B = `${STAMP}-cat-b`;
const CATEGORY_A_EN = `Packaging lines ${STAMP}`;
const CATEGORY_B_EN = `Filling lines ${STAMP}`;
const CATEGORY_A_AR = `خطوط التغليف ${STAMP}`;
const CATEGORY_B_AR = `خطوط التعبئة ${STAMP}`;

const MACHINE_A = {
  slug: `${STAMP}-machine-a`,
  en: `Pack S ${STAMP}`,
  ar: `آلة التغليف S ${STAMP}`,
};
const MACHINE_B = {
  slug: `${STAMP}-machine-b`,
  en: `Pack M ${STAMP}`,
  ar: `آلة التغليف M ${STAMP}`,
};
const MACHINE_C = {
  slug: `${STAMP}-machine-c`,
  en: `Pack L ${STAMP}`,
  ar: `آلة التغليف L ${STAMP}`,
};

const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag22aa'] as const;

type PageViewSeed = {
  dayOffset: number;
  path: string;
  locale: 'ar' | 'en';
  count: number;
};

type LeadSnapshotRow = {
  id: string;
  createdAt: string;
  updatedAt: string;
  name: string;
  email: string | null;
  phone: string | null;
  message: string;
  status: string;
};

type MaintenanceSnapshotRow = LeadSnapshotRow & {
  company: string | null;
  machineModel: string | null;
};

type LeadsSnapshot = {
  contacts: LeadSnapshotRow[];
  maintenance: MaintenanceSnapshotRow[];
};

type PublishingCounts = {
  totalMachines: number;
  publishedMachines: number;
  publishedCategories: number;
};

let session: StorageState | null = null;
let originalLeads: LeadsSnapshot = { contacts: [], maintenance: [] };
let publishing: PublishingCounts = {
  totalMachines: 0,
  publishedMachines: 0,
  publishedCategories: 0,
};

const contactIds: string[] = [];
const maintenanceIds: string[] = [];

function fixtureDay(offset: number): string {
  const now = new Date();
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return new Date(today + offset * DAY_MS).toISOString().slice(0, 10);
}

function fixtureTimestamp(offset: number, hour = 12): string {
  return `${fixtureDay(offset)}T${String(hour).padStart(2, '0')}:00:00.000Z`;
}

function formatNumber(value: number, locale: 'ar' | 'en'): string {
  return new Intl.NumberFormat(
    locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB'
  ).format(value);
}

function formatPercent(value: number, locale: 'ar' | 'en'): string {
  return new Intl.NumberFormat(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', {
    style: 'percent',
    maximumFractionDigits: 1,
  }).format(value / 100);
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

function snapshotLeads(): LeadsSnapshot {
  const snapshot = runInDbValue<LeadsSnapshot>(`
    const contacts = await prisma.contactMessage.findMany({
      orderBy: { createdAt: 'asc' },
    });
    const maintenance = await prisma.maintenanceRequest.findMany({
      orderBy: { createdAt: 'asc' },
    });
    return { contacts, maintenance };
  `);
  if (!snapshot) {
    throw new Error('snapshotLeads: no snapshot returned');
  }
  return snapshot;
}

function clearLeads() {
  runInDb(`
    await prisma.contactMessage.deleteMany({});
    await prisma.maintenanceRequest.deleteMany({});
  `);
}

function restoreLeads(snapshot: LeadsSnapshot) {
  if (snapshot.contacts.length === 0 && snapshot.maintenance.length === 0) {
    return;
  }
  runInDb(`
    const contacts = ${JSON.stringify(snapshot.contacts)}.map((row) => ({
      ...row,
      createdAt: new Date(row.createdAt),
      updatedAt: new Date(row.updatedAt),
    }));
    const maintenance = ${JSON.stringify(snapshot.maintenance)}.map((row) => ({
      ...row,
      createdAt: new Date(row.createdAt),
      updatedAt: new Date(row.updatedAt),
    }));
    await prisma.contactMessage.createMany({ data: contacts });
    await prisma.maintenanceRequest.createMany({ data: maintenance });
  `);
}

function readPublishingCounts(): PublishingCounts {
  const counts = runInDbValue<PublishingCounts>(`
    const [totalMachines, publishedMachines, publishedCategories] =
      await Promise.all([
        prisma.machine.count(),
        // Stage 7a: same public predicate as apps/web — a published machine
        // inside a draft category is hidden and must not count as published.
        prisma.machine.count({
          where: { isPublished: true, category: { isPublished: true } },
        }),
        prisma.machineCategory.count({ where: { isPublished: true } }),
      ]);
    return { totalMachines, publishedMachines, publishedCategories };
  `);
  if (!counts) {
    throw new Error('readPublishingCounts: no counts returned');
  }
  return counts;
}

function seedFixtures() {
  cleanupFixtures(TAG);

  createCategory({
    slug: CATEGORY_A,
    nameEn: CATEGORY_A_EN,
    nameAr: CATEGORY_A_AR,
  });
  createCategory({
    slug: CATEGORY_B,
    nameEn: CATEGORY_B_EN,
    nameAr: CATEGORY_B_AR,
  });

  createMachine({
    slug: MACHINE_A.slug,
    nameEn: MACHINE_A.en,
    nameAr: MACHINE_A.ar,
    shortDescriptionEn: 'Dashboard fixture machine A.',
    shortDescriptionAr: 'آلة اختبار لوحة التحكم أ.',
    categorySlug: CATEGORY_A,
    imageUrl: photoOf(320, 200),
  });
  createMachine({
    slug: MACHINE_B.slug,
    nameEn: MACHINE_B.en,
    nameAr: MACHINE_B.ar,
    shortDescriptionEn: 'Dashboard fixture machine B.',
    shortDescriptionAr: 'آلة اختبار لوحة التحكم ب.',
    categorySlug: CATEGORY_A,
  });
  // A draft machine still has real historical page views; the publishing gauge
  // must count only the published ones.
  createMachine({
    slug: MACHINE_C.slug,
    nameEn: MACHINE_C.en,
    nameAr: MACHINE_C.ar,
    shortDescriptionEn: 'Dashboard fixture machine C.',
    shortDescriptionAr: 'آلة اختبار لوحة التحكم ج.',
    categorySlug: CATEGORY_B,
    isPublished: false,
  });

  // Five current requests, one per real status pattern, plus two in the
  // immediately previous 30-day window for the delta pill.
  const contacts = createContactLeads([
    {
      name: `Contact One ${TAG}`,
      email: 'contact-one@example.com',
      message: 'Dashboard fixture contact one.',
      status: 'NEW',
      createdAt: fixtureTimestamp(-1, 9),
    },
    {
      name: `Contact Two ${TAG}`,
      email: 'contact-two@example.com',
      message: 'Dashboard fixture contact two.',
      status: 'RESOLVED',
      createdAt: fixtureTimestamp(-2, 9),
    },
    {
      name: `Contact Three ${TAG}`,
      email: 'contact-three@example.com',
      message: 'Dashboard fixture contact three.',
      status: 'IN_PROGRESS',
      createdAt: fixtureTimestamp(-5, 9),
    },
    {
      name: `Contact Old ${TAG}`,
      email: 'contact-old@example.com',
      message: 'Dashboard fixture previous contact.',
      status: 'RESOLVED',
      createdAt: fixtureTimestamp(-35, 9),
    },
  ]);
  contactIds.push(...contacts);

  const requests = createMaintenanceLeads([
    {
      name: `Maintenance One ${TAG}`,
      phone: '+201000000001',
      machineModel: `Colina Pack ${STAMP}`,
      message: 'Dashboard fixture maintenance one.',
      status: 'IN_PROGRESS',
      createdAt: fixtureTimestamp(-3, 9),
    },
    {
      name: `Maintenance Two ${TAG}`,
      phone: '+201000000002',
      message: 'Dashboard fixture maintenance two.',
      status: 'NEW',
      createdAt: fixtureTimestamp(-4, 9),
    },
    {
      name: `Maintenance Old ${TAG}`,
      phone: '+201000000003',
      machineModel: `Colina Old ${STAMP}`,
      message: 'Dashboard fixture previous maintenance.',
      status: 'NEW',
      createdAt: fixtureTimestamp(-40, 9),
    },
  ]);
  maintenanceIds.push(...requests);

  // 650 current views across four paths, 150 in the previous window. Machine A
  // is two rows on different days, so the ranking must group them.
  seedPageViews([
    {
      dayOffset: -1,
      path: `/machines/${MACHINE_A.slug}`,
      locale: 'en',
      count: 150,
    },
    {
      dayOffset: -2,
      path: `/machines/${MACHINE_A.slug}`,
      locale: 'ar',
      count: 150,
    },
    {
      dayOffset: -2,
      path: `/machines/${MACHINE_B.slug}`,
      locale: 'en',
      count: 200,
    },
    {
      dayOffset: -3,
      path: `/machines/${MACHINE_C.slug}`,
      locale: 'en',
      count: 100,
    },
    { dayOffset: -4, path: '/', locale: 'en', count: 50 },
    {
      dayOffset: -35,
      path: `/machines/${MACHINE_A.slug}`,
      locale: 'en',
      count: 100,
    },
    { dayOffset: -36, path: '/', locale: 'en', count: 50 },
  ]);

  publishing = readPublishingCounts();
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

async function expectNoHorizontalOverflow(page: Page, label: string) {
  const widths = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    document: document.documentElement.scrollWidth,
    body: document.body.scrollWidth,
  }));
  expect(
    widths.document,
    `${label}: document scroll width`
  ).toBeLessThanOrEqual(widths.viewport + 1);
  expect(widths.body, `${label}: body scroll width`).toBeLessThanOrEqual(
    widths.viewport + 1
  );
}

test.describe('admin dashboard design', () => {
  test.skip(!ADMIN_PASSWORD, 'ADMIN_PASSWORD env is required');
  test.skip(!process.env.DATABASE_URL, 'DATABASE_URL is required');

  test.beforeAll(async ({ browser }) => {
    if (!ADMIN_PASSWORD || !process.env.DATABASE_URL) {
      return;
    }
    originalLeads = snapshotLeads();
    clearLeads();
    resetPageViewDaily();
    seedFixtures();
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
    cleanupFixtures(TAG);
    deleteLeadsByTag(TAG);
    resetPageViewDaily();
    restoreLeads(originalLeads);
  });

  test('KPI numbers, gauge, breakdown and trend match the fixtures', async ({
    browser,
  }) => {
    const { context, page } = await signedInPage(browser);
    const gaugePercent =
      publishing.totalMachines > 0
        ? Math.round(
            (publishing.publishedMachines / publishing.totalMachines) * 1000
          ) / 10
        : 0;

    try {
      for (const locale of ['en', 'ar'] as const) {
        const ar = locale === 'ar';
        await page.goto(`${ADMIN_URL}/${locale}`);

        await expect(
          page.getByTestId('dashboard-kpi-requests-value')
        ).toHaveText(formatNumber(5, locale));
        await expect(page.getByTestId('dashboard-kpi-views-value')).toHaveText(
          formatNumber(650, locale)
        );
        await expect(
          page.getByTestId('dashboard-kpi-machines-value')
        ).toHaveText(formatNumber(publishing.publishedMachines, locale));
        await expect(
          page.getByTestId('dashboard-kpi-categories-value')
        ).toHaveText(formatNumber(publishing.publishedCategories, locale));

        const requestsDelta = page.getByTestId('dashboard-requests-delta');
        await expect(requestsDelta).toHaveAttribute('data-direction', 'up');
        await expect(requestsDelta).toContainText('150');
        const viewsDelta = page.getByTestId('dashboard-views-delta');
        await expect(viewsDelta).toHaveAttribute('data-direction', 'up');
        await expect(viewsDelta).toContainText('333.3');

        const gauge = page.getByTestId('dashboard-gauge');
        await expect(gauge).toHaveAttribute(
          'data-direction',
          ar ? 'rtl' : 'ltr'
        );
        await expect(page.getByTestId('dashboard-gauge-value')).toHaveText(
          formatPercent(gaugePercent, locale)
        );
        await expect(gauge).toContainText(
          `${formatNumber(publishing.publishedMachines, locale)} ${ar ? 'من' : 'of'} ${formatNumber(publishing.totalMachines, locale)}`
        );

        const breakdown = page.getByTestId('dashboard-breakdown');
        await expect(breakdown).toContainText(ar ? 'جديد' : 'New');
        await expect(breakdown).toContainText(
          ar ? 'قيد المعالجة' : 'In progress'
        );
        await expect(breakdown).toContainText(ar ? 'تم الحل' : 'Resolved');
        await expect(page.getByTestId('dashboard-breakdown-NEW')).toContainText(
          formatNumber(2, locale)
        );
        await expect(page.getByTestId('dashboard-breakdown-NEW')).toContainText(
          formatPercent(40, locale)
        );
        await expect(
          page.getByTestId('dashboard-breakdown-IN_PROGRESS')
        ).toContainText(formatPercent(40, locale));
        await expect(
          page.getByTestId('dashboard-breakdown-RESOLVED')
        ).toContainText(formatPercent(20, locale));
        await expect(page.getByTestId('dashboard-breakdown-total')).toHaveText(
          formatNumber(5, locale)
        );
        await expect(
          page.getByTestId('dashboard-breakdown-resolved')
        ).toHaveText(formatNumber(1, locale));

        await expect(page.getByTestId('dashboard-traffic-total')).toHaveText(
          formatNumber(650, locale)
        );
        await expect(
          page.getByTestId('dashboard-traffic-chart').locator('tbody tr')
        ).toHaveCount(30);
        await expect(page.getByTestId('dashboard-traffic-chart')).toContainText(
          ar ? '30' : '30'
        );
      }
    } finally {
      await context.close();
    }
  });

  test('top machines rank real views, link to edit, and the latest requests link to detail', async ({
    browser,
  }) => {
    const { context, page } = await signedInPage(browser);

    try {
      for (const locale of ['en', 'ar'] as const) {
        const ar = locale === 'ar';
        await page.goto(`${ADMIN_URL}/${locale}`);

        const rows = page.getByTestId('dashboard-top-machine');
        await expect(rows).toHaveCount(3);
        await expect(rows.nth(0)).toContainText(
          ar ? MACHINE_A.ar : MACHINE_A.en
        );
        await expect(rows.nth(0)).toContainText(
          ar ? CATEGORY_A_AR : CATEGORY_A_EN
        );
        await expect(rows.nth(0)).toContainText('300');
        await expect(rows.nth(1)).toContainText(
          ar ? MACHINE_B.ar : MACHINE_B.en
        );
        await expect(rows.nth(1)).toContainText('200');
        await expect(rows.nth(2)).toContainText(
          ar ? MACHINE_C.ar : MACHINE_C.en
        );
        await expect(rows.nth(2)).toContainText('100');
        await expect(
          page.getByTestId('dashboard-top-machine').getByRole('link').first()
        ).toHaveAttribute('href', new RegExp(`/${locale}/machines/.+/edit$`));

        const latest = page.getByTestId('dashboard-latest-request');
        await expect(latest).toHaveCount(5);
        await expect(latest.nth(0)).toContainText(`Contact One ${TAG}`);
        await expect(latest.nth(1)).toContainText(`Contact Two ${TAG}`);
        await expect(latest.nth(2)).toContainText(`Maintenance One ${TAG}`);
        await expect(latest.nth(2)).toContainText(`Colina Pack ${STAMP}`);
        await expect(latest.nth(3)).toContainText(`Maintenance Two ${TAG}`);
        await expect(latest.nth(4)).toContainText(`Contact Three ${TAG}`);
        await expect(latest.nth(0)).toContainText(ar ? 'جديد' : 'New');
        await expect(latest.nth(1)).toContainText(ar ? 'تم الحل' : 'Resolved');

        await expect(latest.nth(0).getByRole('link')).toHaveAttribute(
          'href',
          `/${locale}/leads/contact/${contactIds[0]}`
        );
        await expect(latest.nth(2).getByRole('link')).toHaveAttribute(
          'href',
          `/${locale}/leads/maintenance/${maintenanceIds[0]}`
        );
        await expect(
          page
            .getByRole('link', {
              name: ar ? 'عرض الكل' : 'View all',
            })
            .first()
        ).toBeVisible();
      }
    } finally {
      await context.close();
    }
  });

  test('the editor role is still redirected before any dashboard widget', async ({
    browser,
  }) => {
    ensureEditor();
    const state = await loginState(
      browser,
      copyFor('en'),
      EDITOR.email,
      EDITOR.password
    );
    const context = await browser.newContext({ storageState: state });
    const page = await context.newPage();

    try {
      await page.goto(`${ADMIN_URL}/en`);
      await expect(page).toHaveURL(`${ADMIN_URL}/en/machines`);
      await expect(
        page.getByRole('heading', { level: 1, name: 'Machines' })
      ).toBeVisible();
      for (const testId of [
        'dashboard-kpi-requests',
        'dashboard-gauge',
        'dashboard-traffic-chart',
        'dashboard-breakdown',
        'dashboard-top-machines',
        'dashboard-latest-requests',
      ]) {
        await expect(page.getByTestId(testId)).toHaveCount(0);
      }
    } finally {
      await context.close();
      removeEditor();
    }
  });

  test('empty data renders friendly empty states instead of invented charts', async ({
    browser,
  }) => {
    deleteLeadsByTag(TAG);
    resetPageViewDaily();
    const { context, page } = await signedInPage(browser);

    try {
      await page.goto(`${ADMIN_URL}/en`);
      await expect(page.getByTestId('dashboard-kpi-requests-value')).toHaveText(
        '0'
      );
      await expect(page.getByTestId('dashboard-kpi-views-value')).toHaveText(
        '0'
      );
      await expect(page.getByTestId('dashboard-traffic-empty')).toBeVisible();
      await expect(page.getByTestId('dashboard-traffic-chart')).toHaveCount(0);
      await expect(page.getByTestId('dashboard-breakdown-empty')).toBeVisible();
      await expect(
        page.getByTestId('dashboard-top-machines-empty')
      ).toBeVisible();
      await expect(
        page.getByTestId('dashboard-latest-requests-empty')
      ).toBeVisible();
      await expect(page.getByText('No visits yet')).toBeVisible();
      await expect(
        page.getByText(/No customer requests were received/)
      ).toBeVisible();
      await expect(page.getByText(/No machine views recorded/)).toBeVisible();
      await expect(page.getByText('No customer requests yet.')).toBeVisible();
    } finally {
      await context.close();
    }
  });

  test('one h1, correct direction, no overflow and no serious axe findings', async ({
    browser,
  }) => {
    const { context, page } = await signedInPage(browser);

    try {
      for (const width of [1280, 768, 390]) {
        await page.setViewportSize({ width, height: 900 });
        for (const locale of ['en', 'ar'] as const) {
          await page.goto(`${ADMIN_URL}/${locale}`);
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

          await expectNoHorizontalOverflow(page, label);
        }
      }

      for (const width of [1280, 390]) {
        await page.setViewportSize({ width, height: 900 });
        for (const locale of width === 390
          ? (['ar'] as const)
          : (['en', 'ar'] as const)) {
          await page.goto(`${ADMIN_URL}/${locale}`);
          const results = await new AxeBuilder({ page })
            .withTags([...AXE_TAGS])
            .analyze();
          const blocking = results.violations
            .filter(
              (violation) =>
                violation.impact === 'serious' ||
                violation.impact === 'critical'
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
    } finally {
      await context.close();
    }
  });
});
