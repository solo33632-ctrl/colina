import { test, expect, type APIRequestContext, type Page } from '@playwright/test';
import {
  ADMIN_EMAIL,
  ADMIN_PASSWORD,
  ADMIN_URL,
  copyFor,
  loginState,
} from './admin-session';
import {
  DATABASE_URL,
  EDITOR,
  MAINTENANCE_FIXTURE_TAG,
  auditRowsFor,
  createOwnedMaintenanceCategory,
  createOwnedMaintenanceShowcase,
  deleteEditorFixtures,
  ensureEditor,
  removeEditor,
  storedMaintenanceCategory,
  storedMaintenanceShowcase,
} from './admin-editor';
import { runInDbValue } from './db-fixture';

const WEB_URL = process.env.WEB_URL ?? 'http://localhost:3000';
const en = copyFor('en');

// Stage 7b: the super admin's Review queue now has maintenance tabs, the
// sidebar badge and dashboard card count them, approval publishes both
// locales (with per-field fallback for an empty Arabic field), and rejecting
// a maintenance machine deletes it permanently.

const STAMP = `${MAINTENANCE_FIXTURE_TAG}-${Date.now().toString(36)}`;
const CATEGORY_SLUG = `${STAMP}-category`;
const CATEGORY_NAME_EN = `Stage 7b ${STAMP} maintenance line`;
const CATEGORY_NAME_AR = `خط صيانة ${STAMP}`;
const CATEGORY_DESC_EN = `English maintenance line description ${STAMP}.`;

const MACHINE_NAME_EN = `Stage 7b ${STAMP} maintenance machine`;
const MACHINE_NAME_AR = `ماكينة صيانة ${STAMP}`;
const MACHINE_DESC_EN = `English maintenance machine description ${STAMP}.`;

const REJECT_MACHINE_NAME_EN = `Stage 7b ${STAMP} rejected machine`;
const REJECT_MACHINE_NAME_AR = `ماكينة مرفوضة ${STAMP}`;

type Counts = {
  machines: number;
  categories: number;
  maintenanceCategories: number;
  maintenanceShowcases: number;
  total: number;
};

function pendingCounts(): Counts {
  const counts = runInDbValue<Omit<Counts, 'total'>>(`
    const [machines, categories, maintenanceCategories, maintenanceShowcases] =
      await Promise.all([
        prisma.machine.count({
          where: { isPublished: false, createdBy: { role: 'EDITOR' } },
        }),
        prisma.machineCategory.count({
          where: { isPublished: false, createdBy: { role: 'EDITOR' } },
        }),
        prisma.maintenanceCategory.count({
          where: { isPublished: false, createdBy: { role: 'EDITOR' } },
        }),
        prisma.maintenanceShowcase.count({
          where: { isPublished: false, createdBy: { role: 'EDITOR' } },
        }),
      ]);
    return { machines, categories, maintenanceCategories, maintenanceShowcases };
  `);
  if (!counts) {
    throw new Error('pendingCounts: no counts returned');
  }
  return {
    ...counts,
    total:
      counts.machines +
      counts.categories +
      counts.maintenanceCategories +
      counts.maintenanceShowcases,
  };
}

async function readPage(request: APIRequestContext, path: string) {
  const response = await request.get(`${WEB_URL}${path}`);
  return { status: response.status(), html: await response.text() };
}

async function clickDialogButton(
  page: Page,
  triggerName: string
): Promise<void> {
  const trigger = page.getByRole('button', { name: triggerName });
  await expect(async () => {
    await trigger.click();
    await expect(page.getByRole('dialog')).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
  await page
    .getByRole('dialog')
    .getByRole('button', { name: triggerName })
    .click();
}

let baseline: Counts;
let categoryId = '';
let machineId = '';

test.describe('maintenance review queue, approval and rejection', () => {
  test.skip(!DATABASE_URL, 'DATABASE_URL is required for review fixtures');
  test.skip(!ADMIN_PASSWORD, 'ADMIN_PASSWORD env is required');

  test.beforeAll(() => {
    if (!DATABASE_URL) {
      return;
    }
    ensureEditor();
    baseline = pendingCounts();
    // One empty Arabic description on each side proves per-field fallback on
    // the Arabic public pages once approved.
    categoryId = createOwnedMaintenanceCategory({
      slug: CATEGORY_SLUG,
      nameEn: CATEGORY_NAME_EN,
      nameAr: CATEGORY_NAME_AR,
      descriptionEn: CATEGORY_DESC_EN,
      descriptionAr: null,
      createdById: EDITOR.id,
      isPublished: false,
    });
    machineId = createOwnedMaintenanceShowcase({
      nameEn: MACHINE_NAME_EN,
      nameAr: MACHINE_NAME_AR,
      descriptionEn: MACHINE_DESC_EN,
      descriptionAr: null,
      categorySlug: CATEGORY_SLUG,
      createdById: EDITOR.id,
      isPublished: false,
    });
  });

  test.afterAll(() => {
    if (!DATABASE_URL) {
      return;
    }
    deleteEditorFixtures(STAMP);
    removeEditor();
  });

  test('review page shows maintenance tabs, counts, sidebar badge and dashboard card', async ({
    browser,
  }) => {
    test.setTimeout(180_000);
    const state = await loginState(browser, en, ADMIN_EMAIL, ADMIN_PASSWORD);
    const context = await browser.newContext({ storageState: state });
    const page = await context.newPage();

    const expected = {
      maintenanceCategories: baseline.maintenanceCategories + 1,
      maintenanceShowcases: baseline.maintenanceShowcases + 1,
      total: baseline.total + 2,
    };

    await page.goto(`${ADMIN_URL}/en/review`);
    const tabs = page.getByRole('navigation', { name: 'Review queues' });
    const maintenanceCategoriesTab = tabs.getByRole('link', {
      name: /^Maintenance categories/,
    });
    const maintenanceMachinesTab = tabs.getByRole('link', {
      name: /^Maintenance machines/,
    });
    await expect(maintenanceCategoriesTab).toBeVisible();
    await expect(maintenanceMachinesTab).toBeVisible();
    await expect(maintenanceCategoriesTab).toContainText(
      String(expected.maintenanceCategories)
    );
    await expect(maintenanceMachinesTab).toContainText(
      String(expected.maintenanceShowcases)
    );

    const sidebar = page.locator('nav[aria-label="Admin sections"]:visible');
    const reviewLink = sidebar.getByRole('link', { name: /^Review/ });
    const badge = reviewLink.locator('span[title]');
    await expect(badge).toHaveText(String(expected.total));
    await expect(badge).toHaveAttribute(
      'title',
      `${expected.total} pending review`
    );

    await page.goto(`${ADMIN_URL}/en`);
    const dashboardTile = page.getByRole('link', {
      name: new RegExp(`^Awaiting review ${expected.total}`),
    });
    await expect(dashboardTile).toBeVisible();
    await expect(dashboardTile).toHaveAttribute('href', '/en/review');

    const categoryTab = await page.goto(
      `${ADMIN_URL}/en/review?tab=maintenance-categories`
    );
    expect(categoryTab?.ok()).toBe(true);
    const categoryRow = page
      .locator('tr')
      .filter({ has: page.getByText(CATEGORY_NAME_EN, { exact: true }) });
    await expect(categoryRow).toContainText(EDITOR.email);
    await expect(categoryRow).toContainText('Awaiting review');

    await page.goto(
      `${ADMIN_URL}/en/review?tab=maintenance-showcases`
    );
    const machineRow = page
      .locator('tr')
      .filter({ has: page.getByText(MACHINE_NAME_EN, { exact: true }) });
    await expect(machineRow).toContainText(EDITOR.email);
    await expect(machineRow).toContainText('Awaiting review');

    await context.close();
  });

  test('super admin approves both; they publish in both locales with fallback and appear in the sitemap', async ({
    browser,
    request,
  }) => {
    test.setTimeout(240_000);
    const state = await loginState(browser, en, ADMIN_EMAIL, ADMIN_PASSWORD);
    const context = await browser.newContext({ storageState: state });
    const page = await context.newPage();

    // Missing-translation warning on the category, then approve it.
    await page.goto(
      `${ADMIN_URL}/en/review/maintenance-categories/${categoryId}`
    );
    const categoryWarning = page.getByTestId('review-missing-translations');
    await expect(categoryWarning).toBeVisible();
    await expect(
      categoryWarning.getByText('Missing Arabic: Full description')
    ).toBeVisible();
    await clickDialogButton(page, 'Approve and publish');
    await expect(page).toHaveURL(
      `${ADMIN_URL}/en/review?tab=maintenance-categories`
    );
    await expect(page.getByText('Approved and published.')).toBeVisible();
    expect(storedMaintenanceCategory(CATEGORY_SLUG)?.isPublished).toBe(true);

    // Missing-translation warning on the machine, then approve it.
    await page.goto(`${ADMIN_URL}/en/review/maintenance-showcases/${machineId}`);
    const machineWarning = page.getByTestId('review-missing-translations');
    await expect(machineWarning).toBeVisible();
    await expect(
      machineWarning.getByText('Missing Arabic: Full description')
    ).toBeVisible();
    await clickDialogButton(page, 'Approve and publish');
    await expect(page).toHaveURL(
      `${ADMIN_URL}/en/review?tab=maintenance-showcases`
    );
    await expect(page.getByText('Approved and published.')).toBeVisible();
    expect(storedMaintenanceShowcase(machineId)?.isPublished).toBe(true);

    // Audit rows for both approvals, attributed to the super admin.
    const adminId = runInDbValue<string>(`
      const admin = await prisma.adminUser.findUniqueOrThrow({
        where: { email: ${JSON.stringify(ADMIN_EMAIL)} },
        select: { id: true },
      });
      return admin.id;
    `);
    expect(auditRowsFor([`MaintenanceCategory:${CATEGORY_SLUG}`])).toContainEqual({
      action: 'MAINTENANCE_CATEGORY_APPROVE',
      entity: `MaintenanceCategory:${CATEGORY_SLUG}`,
      adminUserId: adminId,
    });
    expect(auditRowsFor([`MaintenanceShowcase:${machineId}`])).toContainEqual({
      action: 'MAINTENANCE_SHOWCASE_APPROVE',
      entity: `MaintenanceShowcase:${machineId}`,
      adminUserId: adminId,
    });

    // Public index and category pages in both languages.
    for (const locale of ['en', 'ar']) {
      const list = await readPage(request, `/${locale}/maintenance`);
      expect(list.status, `/${locale}/maintenance`).toBe(200);
      expect(list.html).toContain(
        locale === 'ar' ? CATEGORY_NAME_AR : CATEGORY_NAME_EN
      );

      const line = await readPage(
        request,
        `/${locale}/maintenance/${CATEGORY_SLUG}`
      );
      expect(line.status).toBe(200);
      expect(line.html).toContain(
        locale === 'ar' ? CATEGORY_NAME_AR : CATEGORY_NAME_EN
      );
      // Arabic description was empty: the English text is the fallback.
      expect(line.html).toContain(CATEGORY_DESC_EN);

      const detail = await readPage(
        request,
        `/${locale}/maintenance/${CATEGORY_SLUG}/${machineId}`
      );
      expect(detail.status).toBe(200);
      expect(detail.html).toContain(
        locale === 'ar' ? MACHINE_NAME_AR : MACHINE_NAME_EN
      );
      // Machine description falls back per field in Arabic too.
      expect(detail.html).toContain(MACHINE_DESC_EN);
    }

    const sitemap = await readPage(request, '/sitemap.xml');
    expect(sitemap.status).toBe(200);
    for (const locale of ['en', 'ar']) {
      expect(sitemap.html).toContain(
        `/${locale}/maintenance/${CATEGORY_SLUG}`
      );
      expect(sitemap.html).toContain(
        `/${locale}/maintenance/${CATEGORY_SLUG}/${machineId}`
      );
    }

    await context.close();
  });

  test('rejecting an editor maintenance machine deletes it permanently', async ({
    browser,
  }) => {
    test.setTimeout(180_000);
    const rejectId = createOwnedMaintenanceShowcase({
      nameEn: REJECT_MACHINE_NAME_EN,
      nameAr: REJECT_MACHINE_NAME_AR,
      categorySlug: CATEGORY_SLUG,
      createdById: EDITOR.id,
      isPublished: false,
    });
    const adminId = runInDbValue<string>(`
      const admin = await prisma.adminUser.findUniqueOrThrow({
        where: { email: ${JSON.stringify(ADMIN_EMAIL)} },
        select: { id: true },
      });
      return admin.id;
    `);

    const state = await loginState(browser, en, ADMIN_EMAIL, ADMIN_PASSWORD);
    const context = await browser.newContext({ storageState: state });
    const page = await context.newPage();

    await page.goto(
      `${ADMIN_URL}/en/review/maintenance-showcases/${rejectId}`
    );
    await expect(
      page.getByRole('heading', { level: 1, name: REJECT_MACHINE_NAME_EN })
    ).toBeVisible();
    await clickDialogButton(page, 'Reject and delete permanently');
    await expect(page).toHaveURL(
      `${ADMIN_URL}/en/review?tab=maintenance-showcases`
    );
    await expect(
      page.getByText('Rejected and deleted permanently.')
    ).toBeVisible();

    expect(storedMaintenanceShowcase(rejectId)).toBeNull();
    expect(auditRowsFor([`MaintenanceShowcase:${rejectId}`])).toContainEqual({
      action: 'MAINTENANCE_SHOWCASE_REJECT',
      entity: `MaintenanceShowcase:${rejectId}`,
      adminUserId: adminId,
    });

    // The rejected machine is gone from the public site as well.
    const detail = await page.request.get(
      `${WEB_URL}/en/maintenance/${CATEGORY_SLUG}/${rejectId}`
    );
    expect(detail.status()).toBe(404);

    await context.close();
  });
});
