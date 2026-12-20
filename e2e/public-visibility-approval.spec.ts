import {
  test,
  expect,
  type APIRequestContext,
  type Page,
} from '@playwright/test';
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
  adminUserId,
  createOwnedCategory,
  createOwnedMachine,
  deleteEditorFixtures,
  ensureEditor,
  removeEditor,
  storedCategory,
  storedMachine,
} from './admin-editor';
import { waitForHydration } from './admin-form';
import { runInDbValue } from './db-fixture';

// Stage 7a: an editor's draft content is invisible until the super admin
// approves it, then appears in both locales on the public site — including
// fields whose Arabic text is empty, which fall back per field to English.
// A published machine inside a draft category stays hidden and the admin
// flags it instead of calling it published.
//
// Every fixture slug/name carries STAMP (which contains `st-7a`) and afterAll
// deletes exactly those rows and audit entries.

const WEB_URL = process.env.WEB_URL ?? 'http://localhost:3000';
const TAG = 'st-7a';
const STAMP = `${TAG}-${Date.now().toString(36)}`;
const en = copyFor('en');

const CATEGORY_SLUG = `${STAMP}-category`;
const CATEGORY_EN = `Stage 7a ${STAMP} category`;
const CATEGORY_AR = `فئة ${STAMP} للاعتماد`;
const CATEGORY_DESC_EN = `English category description ${STAMP}.`;

const FULL_SLUG = `${STAMP}-machine-full`;
const FULL_NAME_EN = `Stage 7a ${STAMP} full machine`;
const FULL_NAME_AR = `آلة ${STAMP} كاملة`;
const FULL_SHORT_EN = `English full-machine short summary ${STAMP}.`;
const FULL_SHORT_AR = `ملخص عربي قصير للآلة الكاملة ${STAMP}.`;
const FULL_DESC_EN = `English full-machine description ${STAMP}.`;
const FULL_DESC_AR = `وصف عربي كامل للآلة ${STAMP}.`;
const FULL_SPECS_EN = `English full-machine specs ${STAMP}.`;
const FULL_SPECS_AR = `مواصفات عربية كاملة للآلة ${STAMP}.`;

const EMPTY_AR_SLUG = `${STAMP}-machine-empty-ar`;
const EMPTY_AR_NAME_EN = `Stage 7a ${STAMP} empty-ar machine`;
const EMPTY_AR_NAME_AR = `آلة ${STAMP} بلا حقول عربية`;
const EMPTY_AR_SHORT_EN = `English empty-ar short summary ${STAMP}.`;
const EMPTY_AR_SHORT_AR = `ملخص عربي قصير للآلة الناقصة ${STAMP}.`;
const EMPTY_AR_DESC_EN = `English fallback description ${STAMP}.`;
const EMPTY_AR_SPECS_EN = `English fallback specs ${STAMP}.`;

const DRAFT_CAT_SLUG = `${STAMP}-draft-category`;
const DRAFT_CAT_EN = `Stage 7a ${STAMP} draft category`;
const DRAFT_CAT_AR = `فئة مسودة ${STAMP}`;
const HIDDEN_SLUG = `${STAMP}-hidden-published`;
const HIDDEN_NAME_EN = `Stage 7a ${STAMP} hidden published machine`;
const HIDDEN_NAME_AR = `آلة ${STAMP} منشورة وفئتها مسودة`;

async function readPage(request: APIRequestContext, path: string) {
  const response = await request.get(`${WEB_URL}${path}`);
  return { status: response.status(), html: await response.text() };
}

async function expectVisible(
  request: APIRequestContext,
  path: string,
  ...texts: string[]
) {
  const { status, html } = await readPage(request, path);
  expect(status, path).toBe(200);
  for (const text of texts) {
    expect(html, `${path} must contain ${text}`).toContain(text);
  }
}

async function expectAbsent(
  request: APIRequestContext,
  path: string,
  expectedStatus: number,
  ...texts: string[]
) {
  const { status, html } = await readPage(request, path);
  expect(status, path).toBe(expectedStatus);
  for (const text of texts) {
    expect(html, `${path} must not contain ${text}`).not.toContain(text);
  }
}

function row(page: Page, text: string) {
  return page
    .locator('tr')
    .filter({ has: page.getByText(text, { exact: true }) });
}

async function approveFromReview(page: Page, tab: 'categories' | 'machines') {
  const trigger = page.getByRole('button', { name: 'Approve and publish' });
  await expect(async () => {
    await trigger.click();
    await expect(page.getByRole('dialog')).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Approve and publish' })
    .click();
  await expect(page).toHaveURL(`${ADMIN_URL}/en/review?tab=${tab}`);
  await expect(page.getByText('Approved and published.')).toBeVisible();
}

test.describe('public visibility after editor approval', () => {
  test.skip(!DATABASE_URL, 'DATABASE_URL is required for visibility fixtures');
  test.skip(!ADMIN_PASSWORD, 'ADMIN_PASSWORD env is required');

  test.beforeAll(() => {
    if (!DATABASE_URL) {
      return;
    }
    ensureEditor();
  });

  test.afterAll(() => {
    if (!DATABASE_URL) {
      return;
    }
    deleteEditorFixtures(STAMP);
    removeEditor();
  });

  test('approval publishes in both locales with per-field fallback; drafts stay hidden and the admin flags a published machine in a draft category', async ({
    browser,
    request,
  }) => {
    test.slow();

    const adminId = adminUserId(ADMIN_EMAIL);

    // A machine already published inside a draft category: the public site
    // must hide it, and the admin must flag it instead of showing Published.
    createOwnedCategory({
      slug: DRAFT_CAT_SLUG,
      nameEn: DRAFT_CAT_EN,
      nameAr: DRAFT_CAT_AR,
      createdById: adminId,
      isPublished: false,
    });
    createOwnedMachine({
      slug: HIDDEN_SLUG,
      nameEn: HIDDEN_NAME_EN,
      nameAr: HIDDEN_NAME_AR,
      categorySlug: DRAFT_CAT_SLUG,
      createdById: adminId,
      isPublished: true,
    });

    // ---- EDITOR creates drafts through the real admin forms -------------
    const editorState = await loginState(
      browser,
      en,
      EDITOR.email,
      EDITOR.password
    );
    const editorContext = await browser.newContext({
      storageState: editorState,
    });
    const editorPage = await editorContext.newPage();

    let categoryId = '';
    let fullMachineId = '';
    let emptyArMachineId = '';

    try {
      await editorPage.goto(`${ADMIN_URL}/en/categories/new`);
      await waitForHydration(editorPage);
      await editorPage.getByLabel('Name (English)').fill(CATEGORY_EN);
      await editorPage.getByLabel('Name (Arabic)').fill(CATEGORY_AR);
      await editorPage.getByLabel('Slug').fill(CATEGORY_SLUG);
      await editorPage
        .getByLabel('Description (English)')
        .fill(CATEGORY_DESC_EN);
      // Description (Arabic) is deliberately left empty.
      await editorPage.getByRole('button', { name: 'Create category' }).click();
      await expect(editorPage).toHaveURL(`${ADMIN_URL}/en/categories`);

      const category = storedCategory(CATEGORY_SLUG);
      expect(category).toMatchObject({
        isPublished: false,
        createdById: EDITOR.id,
      });
      categoryId = category?.id ?? '';
      expect(categoryId).not.toBe('');
      await expect(row(editorPage, CATEGORY_EN)).toContainText('Draft');
      await expect(row(editorPage, CATEGORY_EN)).toContainText(
        'Created by editor'
      );

      await editorPage.goto(`${ADMIN_URL}/en/machines/new`);
      await waitForHydration(editorPage);
      await editorPage.getByLabel('Name (English)').fill(FULL_NAME_EN);
      await editorPage.getByLabel('Name (Arabic)').fill(FULL_NAME_AR);
      await editorPage.getByLabel('Slug').fill(FULL_SLUG);
      await editorPage
        .getByLabel('Category')
        .selectOption({ label: CATEGORY_EN });
      await editorPage
        .getByLabel('Short description (English)')
        .fill(FULL_SHORT_EN);
      await editorPage
        .getByLabel('Short description (Arabic)')
        .fill(FULL_SHORT_AR);
      await editorPage
        .getByLabel('Full description (English)')
        .fill(FULL_DESC_EN);
      await editorPage
        .getByLabel('Full description (Arabic)')
        .fill(FULL_DESC_AR);
      await editorPage.getByLabel('Specs (English)').fill(FULL_SPECS_EN);
      await editorPage.getByLabel('Specs (Arabic)').fill(FULL_SPECS_AR);
      await editorPage.getByRole('button', { name: 'Create machine' }).click();
      await expect(editorPage).toHaveURL(`${ADMIN_URL}/en/machines`);

      const fullMachine = storedMachine(FULL_SLUG);
      expect(fullMachine).toMatchObject({
        isPublished: false,
        createdById: EDITOR.id,
      });
      fullMachineId = fullMachine?.id ?? '';
      expect(fullMachineId).not.toBe('');
      await expect(row(editorPage, FULL_NAME_EN)).toContainText('Draft');
      await expect(row(editorPage, FULL_NAME_EN)).toContainText(
        'Created by editor'
      );

      await editorPage.goto(`${ADMIN_URL}/en/machines/new`);
      await waitForHydration(editorPage);
      await editorPage.getByLabel('Name (English)').fill(EMPTY_AR_NAME_EN);
      await editorPage.getByLabel('Name (Arabic)').fill(EMPTY_AR_NAME_AR);
      await editorPage.getByLabel('Slug').fill(EMPTY_AR_SLUG);
      await editorPage
        .getByLabel('Category')
        .selectOption({ label: CATEGORY_EN });
      await editorPage
        .getByLabel('Short description (English)')
        .fill(EMPTY_AR_SHORT_EN);
      await editorPage
        .getByLabel('Short description (Arabic)')
        .fill(EMPTY_AR_SHORT_AR);
      await editorPage
        .getByLabel('Full description (English)')
        .fill(EMPTY_AR_DESC_EN);
      await editorPage.getByLabel('Specs (English)').fill(EMPTY_AR_SPECS_EN);
      // Full description (Arabic) and Specs (Arabic) are left empty.
      await editorPage.getByRole('button', { name: 'Create machine' }).click();
      await expect(editorPage).toHaveURL(`${ADMIN_URL}/en/machines`);

      const emptyArMachine = storedMachine(EMPTY_AR_SLUG);
      expect(emptyArMachine).toMatchObject({
        isPublished: false,
        createdById: EDITOR.id,
      });
      emptyArMachineId = emptyArMachine?.id ?? '';
      expect(emptyArMachineId).not.toBe('');
      await expect(row(editorPage, EMPTY_AR_NAME_EN)).toContainText('Draft');
      await expect(row(editorPage, EMPTY_AR_NAME_EN)).toContainText(
        'Created by editor'
      );

      const storedEmptyFields = runInDbValue<{
        descriptionAr: string;
        descriptionEn: string;
        specsAr: string;
        specsEn: string;
      }>(`
        return prisma.machine.findUniqueOrThrow({
          where: { slug: ${JSON.stringify(EMPTY_AR_SLUG)} },
          select: {
            descriptionAr: true,
            descriptionEn: true,
            specsAr: true,
            specsEn: true,
          },
        });
      `);
      expect(storedEmptyFields).toEqual({
        descriptionAr: '',
        descriptionEn: EMPTY_AR_DESC_EN,
        specsAr: '',
        specsEn: EMPTY_AR_SPECS_EN,
      });
    } finally {
      await editorContext.close();
    }

    // ---- Before approval: drafts and draft-category machine are hidden --
    for (const locale of ['ar', 'en'] as const) {
      await expectAbsent(
        request,
        `/${locale}/categories/${CATEGORY_SLUG}`,
        404,
        CATEGORY_EN,
        CATEGORY_AR
      );
      await expectAbsent(
        request,
        `/${locale}/machines/${FULL_SLUG}`,
        404,
        FULL_NAME_EN,
        FULL_NAME_AR
      );
      await expectAbsent(
        request,
        `/${locale}/machines/${EMPTY_AR_SLUG}`,
        404,
        EMPTY_AR_NAME_EN,
        EMPTY_AR_NAME_AR
      );
      await expectAbsent(
        request,
        `/${locale}/machines/${HIDDEN_SLUG}`,
        404,
        HIDDEN_NAME_EN,
        HIDDEN_NAME_AR
      );
      await expectAbsent(
        request,
        `/${locale}/categories/${DRAFT_CAT_SLUG}`,
        404,
        DRAFT_CAT_EN,
        DRAFT_CAT_AR
      );
      await expectAbsent(
        request,
        `/${locale}/categories`,
        200,
        CATEGORY_EN,
        CATEGORY_AR,
        DRAFT_CAT_EN,
        DRAFT_CAT_AR
      );
      await expectAbsent(
        request,
        `/${locale}/machines`,
        200,
        FULL_NAME_EN,
        FULL_NAME_AR,
        EMPTY_AR_NAME_EN,
        EMPTY_AR_NAME_AR,
        HIDDEN_NAME_EN,
        HIDDEN_NAME_AR
      );
    }
    await expectAbsent(
      request,
      '/sitemap.xml',
      200,
      CATEGORY_SLUG,
      FULL_SLUG,
      EMPTY_AR_SLUG,
      DRAFT_CAT_SLUG,
      HIDDEN_SLUG
    );

    // ---- SUPER_ADMIN reviews, sees the missing-translation warnings, and approves
    const adminState = await loginState(
      browser,
      en,
      ADMIN_EMAIL,
      ADMIN_PASSWORD
    );
    const adminContext = await browser.newContext({ storageState: adminState });
    const adminPage = await adminContext.newPage();

    try {
      await adminPage.goto(`${ADMIN_URL}/en/review/categories/${categoryId}`);
      const categoryWarning = adminPage.getByTestId(
        'review-missing-translations'
      );
      await expect(categoryWarning).toBeVisible();
      await expect(categoryWarning).toContainText(
        'Some translations are empty'
      );
      await expect(
        categoryWarning.getByText('Missing Arabic: Full description')
      ).toBeVisible();
      await expect(categoryWarning.getByText(/Missing English:/)).toHaveCount(
        0
      );
      await approveFromReview(adminPage, 'categories');
      expect(storedCategory(CATEGORY_SLUG)?.isPublished).toBe(true);

      // The approved category is visible immediately, with its empty Arabic
      // description falling back to the English one on the Arabic page.
      await expectVisible(
        request,
        `/ar/categories/${CATEGORY_SLUG}`,
        CATEGORY_AR,
        CATEGORY_DESC_EN
      );

      await adminPage.goto(`${ADMIN_URL}/en/review/machines/${fullMachineId}`);
      await expect(
        adminPage.getByTestId('review-missing-translations')
      ).toHaveCount(0);
      await approveFromReview(adminPage, 'machines');
      expect(storedMachine(FULL_SLUG)?.isPublished).toBe(true);

      await adminPage.goto(
        `${ADMIN_URL}/en/review/machines/${emptyArMachineId}`
      );
      const machineWarning = adminPage.getByTestId(
        'review-missing-translations'
      );
      await expect(machineWarning).toBeVisible();
      await expect(
        machineWarning.getByText('Missing Arabic: Full description · Specs')
      ).toBeVisible();
      await expect(machineWarning.getByText(/Missing English:/)).toHaveCount(0);
      await approveFromReview(adminPage, 'machines');
      expect(storedMachine(EMPTY_AR_SLUG)?.isPublished).toBe(true);

      // ---- After approval: visible in /ar and /en ----------------------
      for (const locale of ['ar', 'en'] as const) {
        const ar = locale === 'ar';
        const categoryName = ar ? CATEGORY_AR : CATEGORY_EN;
        const fullName = ar ? FULL_NAME_AR : FULL_NAME_EN;
        const fullShort = ar ? FULL_SHORT_AR : FULL_SHORT_EN;
        const fullDesc = ar ? FULL_DESC_AR : FULL_DESC_EN;
        const fullSpecs = ar ? FULL_SPECS_AR : FULL_SPECS_EN;
        const emptyName = ar ? EMPTY_AR_NAME_AR : EMPTY_AR_NAME_EN;
        const emptyShort = ar ? EMPTY_AR_SHORT_AR : EMPTY_AR_SHORT_EN;

        await expectVisible(request, `/${locale}/categories`, categoryName);
        await expectVisible(
          request,
          `/${locale}/categories/${CATEGORY_SLUG}`,
          categoryName,
          CATEGORY_DESC_EN,
          fullName,
          emptyName
        );
        await expectVisible(
          request,
          `/${locale}/machines`,
          fullName,
          emptyName
        );
        await expectVisible(
          request,
          `/${locale}/machines/${FULL_SLUG}`,
          fullName,
          fullShort,
          fullDesc,
          fullSpecs,
          'id="specs-heading"'
        );

        // The empty-Arabic machine falls back per field to English on /ar
        // (and naturally renders English on /en).
        await expectVisible(
          request,
          `/${locale}/machines/${EMPTY_AR_SLUG}`,
          emptyName,
          emptyShort,
          EMPTY_AR_DESC_EN,
          EMPTY_AR_SPECS_EN,
          'id="description-heading"',
          'id="specs-heading"'
        );

        // The published machine in the draft category stays hidden.
        await expectAbsent(
          request,
          `/${locale}/machines/${HIDDEN_SLUG}`,
          404,
          HIDDEN_NAME_EN,
          HIDDEN_NAME_AR
        );
        await expectAbsent(
          request,
          `/${locale}/categories/${DRAFT_CAT_SLUG}`,
          404,
          DRAFT_CAT_EN,
          DRAFT_CAT_AR
        );
        await expectAbsent(
          request,
          `/${locale}/machines`,
          200,
          HIDDEN_NAME_EN,
          HIDDEN_NAME_AR
        );
        await expectAbsent(
          request,
          `/${locale}/categories`,
          200,
          DRAFT_CAT_EN,
          DRAFT_CAT_AR
        );
      }

      const sitemap = await readPage(request, '/sitemap.xml');
      expect(sitemap.status).toBe(200);
      for (const locale of ['ar', 'en'] as const) {
        expect(sitemap.html).toContain(
          `/${locale}/categories/${CATEGORY_SLUG}`
        );
        expect(sitemap.html).toContain(`/${locale}/machines/${FULL_SLUG}`);
        expect(sitemap.html).toContain(`/${locale}/machines/${EMPTY_AR_SLUG}`);
      }
      expect(sitemap.html).not.toContain(DRAFT_CAT_SLUG);
      expect(sitemap.html).not.toContain(HIDDEN_SLUG);

      // ---- Admin flags the published machine in a draft category -------
      await adminPage.goto(
        `${ADMIN_URL}/en/machines?q=${encodeURIComponent(HIDDEN_NAME_EN)}`
      );
      const hiddenRowEn = row(adminPage, HIDDEN_NAME_EN);
      await expect(hiddenRowEn).toBeVisible();
      await expect(hiddenRowEn).toContainText(
        'Hidden on site: its category is a draft'
      );
      await expect(hiddenRowEn).not.toContainText('Published');

      await adminPage.goto(
        `${ADMIN_URL}/ar/machines?q=${encodeURIComponent(HIDDEN_NAME_EN)}`
      );
      const hiddenRowAr = row(adminPage, HIDDEN_NAME_AR);
      await expect(hiddenRowAr).toBeVisible();
      await expect(hiddenRowAr).toContainText('مخفية على الموقع: فئتها مسودة');
    } finally {
      await adminContext.close();
    }
  });
});
