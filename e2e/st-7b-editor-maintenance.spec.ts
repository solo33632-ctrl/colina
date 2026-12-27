import { test, expect, type Browser, type Page } from '@playwright/test';
import {
  ADMIN_URL,
  ADMIN_EMAIL,
  ADMIN_PASSWORD,
  copyFor,
  loginState,
} from './admin-session';
import {
  DATABASE_URL,
  EDITOR,
  EDITOR_B,
  MAINTENANCE_FIXTURE_TAG,
  adminUserId,
  auditRowsFor,
  createOwnedMaintenanceCategory,
  createOwnedMaintenanceShowcase,
  deleteEditorFixtures,
  ensureEditor,
  ensureEditorB,
  removeEditor,
  removeEditorB,
  storedMaintenanceCategory,
  storedMaintenanceShowcase,
} from './admin-editor';
import { openPasteUrl, waitForHydration } from './admin-form';

const en = copyFor('en');
const WEB_URL = process.env.WEB_URL ?? 'http://localhost:3000';

// Stage 7b: editors manage maintenance categories and machines through the
// real forms. They only see and touch their own drafts; approved rows and
// other accounts' rows behave exactly like missing rows. Every fixture carries
// this stamp in its slug/name, and cleanup removes all of it by that tag.

const STAMP = `${MAINTENANCE_FIXTURE_TAG}-${Date.now().toString(36)}`;
const tag = (suffix: string) => `${STAMP}-${suffix}`;
const label = (suffix: string) => `E2E 7b ${STAMP} ${suffix}`;
const photo = (suffix: string) =>
  `https://res.cloudinary.com/demo-cloud/image/upload/v1712345678/colina/${STAMP}-${suffix}.jpg`;

const CATEGORY_SLUG = tag('ui-category');
const CATEGORY_NAME = label('UI maintenance category');
const MACHINE_NAME = label('UI maintenance machine');
const MACHINE_NAME_RENAMED = `${MACHINE_NAME} Renamed`;

const FOREIGN_CATEGORY_SLUG = tag('foreign-category');
const ADMIN_CATEGORY_SLUG = tag('admin-category');
const PUBLISHED_CATEGORY_SLUG = tag('published-category');
const FOREIGN_CATEGORY_NAME = label('Foreign category');
const ADMIN_CATEGORY_NAME = label('Admin category');
const PUBLISHED_CATEGORY_NAME = label('Published category');
const FOREIGN_MACHINE_NAME = label('Foreign machine');
const ADMIN_MACHINE_NAME = label('Admin machine');
const PUBLISHED_MACHINE_NAME = label('Published machine');

let adminId = '';
let foreignCategoryId = '';
let foreignMachineId = '';
let adminCategoryId = '';
let adminMachineId = '';
let publishedCategoryId = '';
let publishedMachineId = '';

function editorContext(
  browser: Browser,
  account: { email: string; password: string }
) {
  return loginState(browser, en, account.email, account.password).then(
    (state) => browser.newContext({ storageState: state })
  );
}

async function stubPhotos(page: Page) {
  await page.route('https://res.cloudinary.com/**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="#EB693F"/></svg>',
    })
  );
}

async function pastePhoto(
  page: Page,
  which: 'before' | 'after',
  url: string
) {
  const toggle =
    which === 'before'
      ? page.getByRole('button', { name: 'Paste a URL for the before photo' })
      : page.getByRole('button', { name: 'Paste a URL for the after photo' });
  await openPasteUrl(toggle, page.locator(`#showcase-${which}-url`));
  await page.locator(`#showcase-${which}-url`).fill(url);
}

function row(page: Page, text: string) {
  return page.locator('tr').filter({ has: page.getByText(text, { exact: true }) });
}

test.describe('editor maintenance ownership and drafts', () => {
  test.skip(!DATABASE_URL, 'DATABASE_URL is required for maintenance fixtures');
  test.skip(!ADMIN_PASSWORD, 'ADMIN_PASSWORD env is required');

  test.beforeAll(() => {
    ensureEditor();
    ensureEditorB();
    adminId = adminUserId(ADMIN_EMAIL);

    foreignCategoryId = createOwnedMaintenanceCategory({
      slug: FOREIGN_CATEGORY_SLUG,
      nameEn: FOREIGN_CATEGORY_NAME,
      nameAr: `فئة محرر آخر ${STAMP}`,
      createdById: EDITOR_B.id,
      isPublished: false,
    });
    foreignMachineId = createOwnedMaintenanceShowcase({
      nameEn: FOREIGN_MACHINE_NAME,
      nameAr: `ماكينة محرر آخر ${STAMP}`,
      categorySlug: FOREIGN_CATEGORY_SLUG,
      createdById: EDITOR_B.id,
      isPublished: false,
    });
    adminCategoryId = createOwnedMaintenanceCategory({
      slug: ADMIN_CATEGORY_SLUG,
      nameEn: ADMIN_CATEGORY_NAME,
      nameAr: `فئة المدير ${STAMP}`,
      createdById: adminId,
      isPublished: false,
    });
    adminMachineId = createOwnedMaintenanceShowcase({
      nameEn: ADMIN_MACHINE_NAME,
      nameAr: `ماكينة المدير ${STAMP}`,
      categorySlug: ADMIN_CATEGORY_SLUG,
      createdById: adminId,
      isPublished: false,
    });
    publishedCategoryId = createOwnedMaintenanceCategory({
      slug: PUBLISHED_CATEGORY_SLUG,
      nameEn: PUBLISHED_CATEGORY_NAME,
      nameAr: `فئة منشورة ${STAMP}`,
      createdById: EDITOR.id,
      isPublished: true,
    });
    publishedMachineId = createOwnedMaintenanceShowcase({
      nameEn: PUBLISHED_MACHINE_NAME,
      nameAr: `ماكينة منشورة ${STAMP}`,
      categorySlug: PUBLISHED_CATEGORY_SLUG,
      createdById: EDITOR.id,
      isPublished: true,
    });
  });

  test.afterAll(() => {
    if (!DATABASE_URL) {
      return;
    }
    deleteEditorFixtures(STAMP);
    removeEditorB();
    removeEditor();
  });

  test('editor creates draft maintenance category and machine through the UI', async ({
    browser,
  }) => {
    test.setTimeout(240_000);
    const context = await editorContext(browser, EDITOR);
    const page = await context.newPage();
    await stubPhotos(page);

    // Create a maintenance category through the real editor form. It is saved
    // as a draft and owned by the signed-in editor.
    await page.goto(`${ADMIN_URL}/en/maintenance-categories/new`);
    await waitForHydration(page);
    await expect(
      page.getByText(
        'This category is a draft. An administrator must publish it before it appears on the public site. New categories are saved as drafts.'
      )
    ).toBeVisible();
    await page.getByLabel('Name', { exact: true }).fill(CATEGORY_NAME);
    await page.getByLabel('الاسم').fill(`فئة صيانة ${STAMP}`);
    await page.getByLabel('Slug').fill(CATEGORY_SLUG);
    await openPasteUrl(
      page.getByRole('button', { name: 'Or paste a URL' }),
      page.locator('#maintenance-category-image-url')
    );
    await page.locator('#maintenance-category-image-url').fill(photo('cover'));
    await page.getByRole('button', { name: 'Create category' }).click();
    await expect(page).toHaveURL(`${ADMIN_URL}/en/maintenance-categories`);

    const category = storedMaintenanceCategory(CATEGORY_SLUG);
    expect(category).toMatchObject({
      nameEn: CATEGORY_NAME,
      createdById: EDITOR.id,
      isPublished: false,
      imageUrl: photo('cover'),
    });
    expect(auditRowsFor([`MaintenanceCategory:${CATEGORY_SLUG}`])).toEqual([
      {
        action: 'MAINTENANCE_CATEGORY_CREATE',
        entity: `MaintenanceCategory:${CATEGORY_SLUG}`,
        adminUserId: EDITOR.id,
      },
    ]);

    // Create a maintenance machine in that category.
    await page.goto(`${ADMIN_URL}/en/maintenance-showcase/new`);
    await waitForHydration(page);
    await expect(
      page.getByText(
        'This machine is a draft. An administrator must publish it before it appears on the public site. New machines are saved as drafts.'
      )
    ).toBeVisible();
    await page.getByLabel('Machine name').fill(MACHINE_NAME);
    await page.getByLabel('اسم الماكينة').fill(`ماكينة صيانة ${STAMP}`);
    await page.getByLabel('Category').selectOption({ label: CATEGORY_NAME });
    await pastePhoto(page, 'before', photo('before'));
    await pastePhoto(page, 'after', photo('after'));
    await page.getByRole('button', { name: 'Create machine' }).click();
    await expect(page).toHaveURL(`${ADMIN_URL}/en/maintenance-showcase`);

    const machineRow = row(page, MACHINE_NAME);
    await expect(machineRow).toHaveCount(1);
    await expect(machineRow).toContainText('Draft');
    await expect(machineRow).toContainText('Created by editor');

    const categoryRow = await page.goto(`${ADMIN_URL}/en/maintenance-categories`);
    expect(categoryRow?.ok()).toBe(true);
    const createdCategoryRow = row(page, CATEGORY_NAME);
    await expect(createdCategoryRow).toHaveCount(1);
    await expect(createdCategoryRow).toContainText('Draft');
    await expect(createdCategoryRow).toContainText('Created by editor');

    // Both new rows are drafts in the database, owned by the editor, and the
    // audit log attributes the create to that editor.
    await page.goto(`${ADMIN_URL}/en/maintenance-showcase`);
    const machineEditHref = await row(page, MACHINE_NAME)
      .getByRole('link', { name: 'Edit' })
      .getAttribute('href');
    expect(machineEditHref).toBeTruthy();
    const machineId = machineEditHref!.split('/').filter(Boolean).slice(-2)[0];
    const storedMachine = storedMaintenanceShowcase(machineId);
    expect(storedMachine).toMatchObject({
      nameEn: MACHINE_NAME,
      createdById: EDITOR.id,
      isPublished: false,
      categoryId: category!.id,
    });
    expect(auditRowsFor([`MaintenanceShowcase:${machineId}`])).toEqual([
      {
        action: 'MAINTENANCE_SHOWCASE_CREATE',
        entity: `MaintenanceShowcase:${machineId}`,
        adminUserId: EDITOR.id,
      },
    ]);

    // The editor list contains only their own items: own drafts and own
    // published rows, never another editor's or the super admin's.
    await page.goto(`${ADMIN_URL}/en/maintenance-categories`);
    await expect(row(page, CATEGORY_NAME)).toHaveCount(1);
    await expect(row(page, PUBLISHED_CATEGORY_NAME)).toHaveCount(1);
    await expect(row(page, FOREIGN_CATEGORY_NAME)).toHaveCount(0);
    await expect(row(page, ADMIN_CATEGORY_NAME)).toHaveCount(0);
    // A published row has no edit/delete actions for an editor.
    await expect(
      row(page, PUBLISHED_CATEGORY_NAME).getByRole('link', { name: 'Edit' })
    ).toHaveCount(0);
    await expect(
      row(page, PUBLISHED_CATEGORY_NAME).getByRole('button')
    ).toHaveCount(0);

    await page.goto(`${ADMIN_URL}/en/maintenance-showcase`);
    await expect(row(page, MACHINE_NAME)).toHaveCount(1);
    await expect(row(page, PUBLISHED_MACHINE_NAME)).toHaveCount(1);
    await expect(row(page, FOREIGN_MACHINE_NAME)).toHaveCount(0);
    await expect(row(page, ADMIN_MACHINE_NAME)).toHaveCount(0);
    await expect(
      row(page, MACHINE_NAME).getByRole('link', { name: 'Edit' })
    ).toHaveCount(1);
    await expect(
      row(page, PUBLISHED_MACHINE_NAME).getByRole('link', { name: 'Edit' })
    ).toHaveCount(0);
    await expect(
      row(page, PUBLISHED_MACHINE_NAME).getByRole('button')
    ).toHaveCount(0);

    // Awaiting-review filter matches own drafts only.
    await page.goto(
      `${ADMIN_URL}/en/maintenance-categories?status=awaiting-review`
    );
    await expect(
      page.locator('#maintenance-category-status-filter')
    ).toHaveValue('awaiting-review');
    await expect(row(page, CATEGORY_NAME)).toHaveCount(1);
    await expect(row(page, PUBLISHED_CATEGORY_NAME)).toHaveCount(0);
    await page.goto(
      `${ADMIN_URL}/en/maintenance-showcase?status=awaiting-review`
    );
    await expect(page.locator('#showcase-status-filter')).toHaveValue(
      'awaiting-review'
    );
    await expect(row(page, MACHINE_NAME)).toHaveCount(1);
    await expect(row(page, PUBLISHED_MACHINE_NAME)).toHaveCount(0);

    // Drafts are invisible on the public site and in the sitemap, in both
    // languages.
    for (const locale of ['en', 'ar']) {
      await page.goto(`${WEB_URL}/${locale}/maintenance`);
      await expect(page.locator('body')).not.toContainText(CATEGORY_NAME);
      await expect(page.locator('body')).not.toContainText(MACHINE_NAME);
    }
    const webUrl = WEB_URL;
    for (const path of [
      `/en/maintenance/${CATEGORY_SLUG}`,
      `/ar/maintenance/${CATEGORY_SLUG}`,
      `/en/maintenance/${CATEGORY_SLUG}/${machineId}`,
      `/ar/maintenance/${CATEGORY_SLUG}/${machineId}`,
    ]) {
      const response = await page.goto(`${webUrl}${path}`);
      expect(response?.status(), path).toBe(404);
    }
    const sitemap = await page.goto(`${webUrl}/sitemap.xml`);
    expect(sitemap?.status()).toBe(200);
    const sitemapText = await sitemap!.text();
    expect(sitemapText).not.toContain(CATEGORY_SLUG);
    expect(sitemapText).not.toContain(machineId);

    // The editor can still edit their own draft category and machine.
    await page.goto(`${ADMIN_URL}/en/maintenance-categories`);
    await row(page, CATEGORY_NAME).getByRole('link', { name: 'Edit' }).click();
    await waitForHydration(page);
    await expect(page.getByLabel('Name', { exact: true })).toHaveValue(
      CATEGORY_NAME
    );
    await page.getByLabel('Name', { exact: true }).fill(`${CATEGORY_NAME} Renamed`);
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page).toHaveURL(`${ADMIN_URL}/en/maintenance-categories`);
    expect(storedMaintenanceCategory(CATEGORY_SLUG)).toMatchObject({
      nameEn: `${CATEGORY_NAME} Renamed`,
      isPublished: false,
      createdById: EDITOR.id,
    });

    await page.goto(`${ADMIN_URL}/en/maintenance-showcase`);
    await row(page, MACHINE_NAME).getByRole('link', { name: 'Edit' }).click();
    await waitForHydration(page);
    await expect(page.getByLabel('Machine name')).toHaveValue(MACHINE_NAME);
    await page.getByLabel('Machine name').fill(MACHINE_NAME_RENAMED);
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page).toHaveURL(`${ADMIN_URL}/en/maintenance-showcase`);
    expect(storedMaintenanceShowcase(machineId)).toMatchObject({
      nameEn: MACHINE_NAME_RENAMED,
      isPublished: false,
      createdById: EDITOR.id,
    });

    await context.close();
  });

  test('editor cannot open, edit or delete foreign, admin or published items', async ({
    browser,
  }) => {
    const context = await editorContext(browser, EDITOR);
    const page = await context.newPage();
    await stubPhotos(page);

    const categoryIds = [
      foreignCategoryId,
      adminCategoryId,
      publishedCategoryId,
    ];
    for (const id of categoryIds) {
      const response = await page.goto(
        `${ADMIN_URL}/en/maintenance-categories/${id}/edit`
      );
      expect(response?.status(), `category ${id}`).toBe(404);
      await expect(page.getByRole('button', { name: 'Save changes' })).toHaveCount(0);
    }

    const machineIds = [foreignMachineId, adminMachineId, publishedMachineId];
    for (const id of machineIds) {
      const response = await page.goto(
        `${ADMIN_URL}/en/maintenance-showcase/${id}/edit`
      );
      expect(response?.status(), `showcase ${id}`).toBe(404);
      await expect(page.getByRole('button', { name: 'Save changes' })).toHaveCount(0);
    }

    // None of these rows are reachable from the editor's own management lists
    // either.
    await page.goto(`${ADMIN_URL}/en/maintenance-categories`);
    for (const name of [
      FOREIGN_CATEGORY_NAME,
      ADMIN_CATEGORY_NAME,
    ]) {
      await expect(row(page, name)).toHaveCount(0);
    }
    await page.goto(`${ADMIN_URL}/en/maintenance-showcase`);
    for (const name of [FOREIGN_MACHINE_NAME, ADMIN_MACHINE_NAME]) {
      await expect(row(page, name)).toHaveCount(0);
    }

    await context.close();
  });
});
