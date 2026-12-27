import AxeBuilder from '@axe-core/playwright';
import { test, expect, type Page } from '@playwright/test';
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
  auditRowsFor,
  createOwnedCategory,
  createOwnedMachine,
  deleteEditorFixtures,
  ensureEditor,
  removeEditor,
  storedCategory,
  storedMachine,
} from './admin-editor';
import { createAuditLogs, photoOf, runInDbValue } from './db-fixture';

// Stage 5c: the owner's Review queue for editor submissions.
//
// The fixtures are written straight to colina_test: a throwaway editor owns a
// pending category and two pending machines, one of which sits in a published
// category (so approving it has a public effect) and one in the pending
// category (so the draft-category warning is real). Every slug carries STAMP,
// and afterAll removes exactly those rows and their audit entries.

const WEB_URL = process.env.WEB_URL ?? 'http://localhost:3000';
const STAMP = `st-5c-${Date.now().toString(36)}`;

const PUBLISHED_CAT_SLUG = `${STAMP}-published-category`;
const PENDING_CAT_SLUG = `${STAMP}-pending-category`;
const MACHINE_SLUG = `${STAMP}-machine`;
const DRAFT_CAT_MACHINE_SLUG = `${STAMP}-draft-category-machine`;

const PUBLISHED_CAT = {
  en: `E2E 5c ${STAMP} published category`,
  ar: `فئة منشورة 5c ${STAMP}`,
};
const PENDING_CAT = {
  en: `E2E 5c ${STAMP} pending category`,
  ar: `فئة معلّقة 5c ${STAMP}`,
};
const MACHINE = {
  en: `E2E 5c ${STAMP} machine`,
  ar: `آلة معلّقة 5c ${STAMP}`,
};
const DRAFT_CAT_MACHINE = {
  en: `E2E 5c ${STAMP} draft category machine`,
  ar: `آلة الفئة المسودة 5c ${STAMP}`,
};

const IMAGE_ONE = photoOf(960, 640);
const IMAGE_TWO = photoOf(640, 960);
const CATEGORY_IMAGE = photoOf(800, 500);
const DATASHEET = `https://example.com/${STAMP}/datasheet.pdf`;

const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag22aa'] as const;

function pendingCounts(): {
  machines: number;
  categories: number;
  maintenanceCategories: number;
  maintenanceShowcases: number;
  total: number;
} {
  const counts = runInDbValue<{
    machines: number;
    categories: number;
    maintenanceCategories: number;
    maintenanceShowcases: number;
  }>(`
    const [machines, categories, maintenanceCategories, maintenanceShowcases] =
      await Promise.all([
        prisma.machine.count({
          where: {
            isPublished: false,
            createdBy: { role: 'EDITOR' },
          },
        }),
        prisma.machineCategory.count({
          where: {
            isPublished: false,
            createdBy: { role: 'EDITOR' },
          },
        }),
        prisma.maintenanceCategory.count({
          where: {
            isPublished: false,
            createdBy: { role: 'EDITOR' },
          },
        }),
        prisma.maintenanceShowcase.count({
          where: {
            isPublished: false,
            createdBy: { role: 'EDITOR' },
          },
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

async function expectNoSeriousAxe(page: Page, label: string) {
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
      help: violation.help,
      targets: violation.nodes.map((node) => node.target),
    }));
  expect(blocking, `${label}: serious or critical axe violations`).toEqual([]);
}

/** Click a client-rendered button and wait for its dialog, tolerating hydration. */
async function openDialog(page: Page, triggerName: string) {
  const trigger = page.getByRole('button', { name: triggerName });
  await expect(async () => {
    await trigger.click();
    await expect(page.getByRole('dialog')).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
  return page.getByRole('dialog');
}

test.describe('review queue for editor submissions', () => {
  test.skip(!DATABASE_URL, 'DATABASE_URL is required for review fixtures');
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

  test('queue counts, details, approve, reject, warning and editor denial', async ({
    browser,
    request,
  }) => {
    test.slow();

    const baseline = pendingCounts();
    const adminId = adminUserId(ADMIN_EMAIL);
    const currentYear = String(new Date().getFullYear());

    const publishedCategoryId = createOwnedCategory({
      slug: PUBLISHED_CAT_SLUG,
      nameEn: PUBLISHED_CAT.en,
      nameAr: PUBLISHED_CAT.ar,
      createdById: EDITOR.id,
      isPublished: true,
    });
    const pendingCategoryId = createOwnedCategory({
      slug: PENDING_CAT_SLUG,
      nameEn: PENDING_CAT.en,
      nameAr: PENDING_CAT.ar,
      createdById: EDITOR.id,
      isPublished: false,
      image: CATEGORY_IMAGE,
    });
    const machineId = createOwnedMachine({
      slug: MACHINE_SLUG,
      nameEn: MACHINE.en,
      nameAr: MACHINE.ar,
      categorySlug: PUBLISHED_CAT_SLUG,
      createdById: EDITOR.id,
      isPublished: false,
      featured: true,
      datasheetUrl: DATASHEET,
      images: [
        { url: IMAGE_ONE, position: 0 },
        { url: IMAGE_TWO, position: 1 },
      ],
    });
    const draftCategoryMachineId = createOwnedMachine({
      slug: DRAFT_CAT_MACHINE_SLUG,
      nameEn: DRAFT_CAT_MACHINE.en,
      nameAr: DRAFT_CAT_MACHINE.ar,
      categorySlug: PENDING_CAT_SLUG,
      createdById: EDITOR.id,
      isPublished: false,
      images: [{ url: photoOf(400, 300), position: 0 }],
    });

    // The detail page's "last edited by" reads the newest update audit row;
    // an editor save is exactly what the owner needs to see there.
    createAuditLogs([
      {
        action: 'MACHINE_UPDATE',
        entity: `Machine:${MACHINE_SLUG}`,
        adminEmail: EDITOR.email,
        details: {
          changes: [],
          label: { en: MACHINE.en, ar: MACHINE.ar },
          search: `${MACHINE.en} ${MACHINE.ar}`.toLowerCase(),
        },
      },
    ]);

    expect(publishedCategoryId).not.toBe('');
    expect(pendingCategoryId).not.toBe('');
    expect(machineId).not.toBe('');
    expect(draftCategoryMachineId).not.toBe('');

    const expectedMachines = baseline.machines + 2;
    const expectedCategories = baseline.categories + 1;
    const expectedTotal = baseline.total + 3;

    const session = await loginState(
      browser,
      copyFor('en'),
      ADMIN_EMAIL,
      ADMIN_PASSWORD
    );
    const admin = await browser.newContext({ storageState: session });
    const page = await admin.newPage();

    try {
      // ---- queue: counts, badge, row fields and axe ----------------------
      await page.goto(`${ADMIN_URL}/en/review`);
      await expect(page.getByRole('main')).toBeVisible();
      await expect(
        page.getByRole('heading', { level: 1, name: 'Review' })
      ).toBeVisible();

      const tabs = page.getByRole('navigation', { name: 'Review queues' });
      const machinesTab = tabs.getByRole('link', { name: /^Machines/ });
      const categoriesTab = tabs.getByRole('link', { name: /^Categories/ });
      await expect(machinesTab).toContainText(String(expectedMachines));
      await expect(categoriesTab).toContainText(String(expectedCategories));

      const sidebar = page.locator('nav[aria-label="Admin sections"]:visible');
      const reviewLink = sidebar.getByRole('link', { name: /^Review/ });
      await expect(reviewLink).toBeVisible();
      const badge = reviewLink.locator('span[title]');
      await expect(badge).toHaveText(String(expectedTotal));
      await expect(badge).toHaveAttribute(
        'title',
        `${expectedTotal} pending review`
      );

      await expectNoSeriousAxe(page, 'en review queue');

      // The dashboard tile is the second entrance to the same queue.
      await page.goto(`${ADMIN_URL}/en`);
      const dashboardTile = page.getByRole('link', {
        name: new RegExp(`^Awaiting review ${expectedTotal}`),
      });
      await expect(dashboardTile).toBeVisible();
      await expect(dashboardTile).toHaveAttribute('href', '/en/review');

      // Search finds the submission and shows the fields the brief names.
      await page.goto(
        `${ADMIN_URL}/en/review?tab=machines&q=${encodeURIComponent(MACHINE.en)}`
      );
      const machineRow = page
        .locator('tr')
        .filter({ has: page.getByText(MACHINE.en, { exact: true }) });
      await expect(machineRow).toBeVisible();
      await expect(machineRow).toContainText(EDITOR.email);
      await expect(machineRow).toContainText('Awaiting review');

      // ---- Arabic queue and RTL -----------------------------------------
      await page.goto(
        `${ADMIN_URL}/ar/review?tab=machines&q=${encodeURIComponent(MACHINE.ar)}`
      );
      await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
      await expect(
        page.getByRole('heading', { level: 1, name: 'المراجعة' })
      ).toBeVisible();
      await expect(
        page.getByText(MACHINE.ar, { exact: true }).first()
      ).toBeVisible();
      await expectNoSeriousAxe(page, 'ar review queue');

      // ---- machine detail: everything, both images, last editor ----------
      await page.goto(`${ADMIN_URL}/en/review/machines/${machineId}`);
      await expect(
        page.getByRole('heading', { level: 1, name: MACHINE.en })
      ).toBeVisible();
      await expect(page.getByText(MACHINE.ar, { exact: true })).toBeVisible();
      await expect(
        page.getByText('Fixture machine, short description.', { exact: true })
      ).toBeVisible();
      await expect(
        page.getByText('Fixture machine full description.', { exact: true })
      ).toBeVisible();
      await expect(
        page.getByText('Fixture specs.', { exact: true })
      ).toBeVisible();
      await expect(page.getByText(MACHINE_SLUG, { exact: true })).toBeVisible();
      await expect(
        page.getByRole('link', { name: PUBLISHED_CAT.en })
      ).toBeVisible();
      await expect(
        page.getByRole('link', { name: 'Datasheet' })
      ).toHaveAttribute('href', DATASHEET);
      await expect(page.getByText('Yes', { exact: true })).toBeVisible();
      const visibility = page
        .locator('dt')
        .filter({ hasText: 'Current visibility' })
        .locator('..');
      await expect(visibility).toContainText('Awaiting review');
      await expect(page.getByText('Last edited by')).toBeVisible();
      const createdBy = page
        .locator('dt')
        .filter({ hasText: 'Created by' })
        .locator('..');
      const lastEditedBy = page
        .locator('dt')
        .filter({ hasText: 'Last edited by' })
        .locator('..');
      await expect(createdBy).toContainText(EDITOR.email);
      await expect(createdBy).toContainText(currentYear);
      await expect(lastEditedBy).toContainText(EDITOR.email);
      await expect(lastEditedBy).toContainText(currentYear);
      await expect(lastEditedBy).not.toContainText('No edits since submission');
      await expect(
        page.getByRole('img', { name: `Image 1 of ${MACHINE.en}` })
      ).toBeVisible();
      await expect(
        page.getByRole('img', { name: `Image 2 of ${MACHINE.en}` })
      ).toBeVisible();
      await expectNoSeriousAxe(page, 'en machine review detail');

      // ---- approve: public, audited, gone from the queue -----------------
      const approveDialog = await openDialog(page, 'Approve and publish');
      await expect(approveDialog).toHaveAccessibleName('Approve and publish');
      await expect(approveDialog).toContainText(MACHINE.en);
      await approveDialog
        .getByRole('button', { name: 'Approve and publish' })
        .click();

      await expect(page).toHaveURL(`${ADMIN_URL}/en/review?tab=machines`);
      await expect(page.getByText('Approved and published.')).toBeVisible();
      expect(storedMachine(MACHINE_SLUG)?.isPublished).toBe(true);

      const publicMachine = await request.get(
        `${WEB_URL}/en/machines/${MACHINE_SLUG}`
      );
      expect(publicMachine.status()).toBe(200);
      expect(await publicMachine.text()).toContain(MACHINE.en);

      const approveAudit = auditRowsFor([`Machine:${MACHINE_SLUG}`]);
      expect(approveAudit).toContainEqual({
        action: 'MACHINE_APPROVE',
        entity: `Machine:${MACHINE_SLUG}`,
        adminUserId: adminId,
      });

      await page.goto(
        `${ADMIN_URL}/en/review?tab=machines&q=${encodeURIComponent(MACHINE.en)}`
      );
      await expect(
        page.getByText('Nothing matches the current search or filter.')
      ).toBeVisible();

      // ---- pending machine in a draft category warns ---------------------
      await page.goto(
        `${ADMIN_URL}/en/review/machines/${draftCategoryMachineId}`
      );
      await expect(
        page.getByText(
          'This machine will stay hidden until its category is published.'
        )
      ).toBeVisible();
      await expect(
        page.getByRole('link', { name: 'Review the category' })
      ).toHaveAttribute('href', `/en/review/categories/${pendingCategoryId}`);
      await expectNoSeriousAxe(page, 'en draft-category machine detail');

      // ---- category detail: blocked while it still has machines ----------
      await page.goto(`${ADMIN_URL}/en/review/categories/${pendingCategoryId}`);
      await expect(
        page.getByRole('heading', { level: 1, name: PENDING_CAT.en })
      ).toBeVisible();
      await expect(
        page.getByText('This category cannot be rejected yet')
      ).toBeVisible();
      await expect(
        page.getByText(
          'This category still contains 1 machine. Reject or move them first.'
        )
      ).toBeVisible();
      await expect(
        page.getByText(PENDING_CAT_SLUG, { exact: true })
      ).toBeVisible();
      await expect(
        page.getByText('Fixture category.', { exact: true })
      ).toBeVisible();
      await expect(
        page.getByText('فئة اختبار.', { exact: true })
      ).toBeVisible();
      const categoryCreator = page
        .locator('dt')
        .filter({ hasText: 'Created by' })
        .locator('..');
      await expect(categoryCreator).toContainText(EDITOR.email);
      await expect(categoryCreator).toContainText(currentYear);
      await expect(
        page.getByRole('link', {
          name: 'Review pending machines in this category',
        })
      ).toHaveAttribute(
        'href',
        `/en/machines?category=${pendingCategoryId}&status=awaiting-review`
      );
      await expect(
        page.getByRole('img', { name: `Image 1 of ${PENDING_CAT.en}` })
      ).toBeVisible();
      await expectNoSeriousAxe(page, 'en category review detail');

      // ---- reject the machine: permanent delete plus audit ---------------
      await page.goto(
        `${ADMIN_URL}/en/review/machines/${draftCategoryMachineId}`
      );
      const rejectMachineDialog = await openDialog(
        page,
        'Reject and delete permanently'
      );
      await expect(rejectMachineDialog).toContainText('cannot be undone');
      await expect(rejectMachineDialog).toContainText(
        'Image files stay in the media library'
      );
      await rejectMachineDialog
        .getByRole('button', { name: 'Reject and delete permanently' })
        .click();

      await expect(page).toHaveURL(`${ADMIN_URL}/en/review?tab=machines`);
      await expect(
        page.getByText('Rejected and deleted permanently.')
      ).toBeVisible();
      expect(storedMachine(DRAFT_CAT_MACHINE_SLUG)).toBeNull();
      expect(
        auditRowsFor([`Machine:${DRAFT_CAT_MACHINE_SLUG}`])
      ).toContainEqual({
        action: 'MACHINE_REJECT',
        entity: `Machine:${DRAFT_CAT_MACHINE_SLUG}`,
        adminUserId: adminId,
      });

      // The category is empty now, so the block is gone and reject works.
      await page.goto(`${ADMIN_URL}/en/review/categories/${pendingCategoryId}`);
      await expect(
        page.getByText('This category cannot be rejected yet')
      ).toHaveCount(0);
      const rejectCategoryDialog = await openDialog(
        page,
        'Reject and delete permanently'
      );
      await rejectCategoryDialog
        .getByRole('button', { name: 'Reject and delete permanently' })
        .click();
      await expect(page).toHaveURL(`${ADMIN_URL}/en/review?tab=categories`);
      expect(storedCategory(PENDING_CAT_SLUG)).toBeNull();
      expect(
        auditRowsFor([`MachineCategory:${PENDING_CAT_SLUG}`])
      ).toContainEqual({
        action: 'CATEGORY_REJECT',
        entity: `MachineCategory:${PENDING_CAT_SLUG}`,
        adminUserId: adminId,
      });
    } finally {
      await admin.close();
    }

    // ---- the editor cannot open the queue or its detail pages -----------
    const editorState = await loginState(
      browser,
      copyFor('en'),
      EDITOR.email,
      EDITOR.password
    );
    const editor = await browser.newContext({ storageState: editorState });
    const editorPage = await editor.newPage();
    try {
      await editorPage.goto(`${ADMIN_URL}/en/review`);
      await expect(editorPage).toHaveURL(`${ADMIN_URL}/en/machines`);

      await editorPage.goto(
        `${ADMIN_URL}/en/review/machines/${draftCategoryMachineId}`
      );
      await expect(editorPage).toHaveURL(`${ADMIN_URL}/en/machines`);

      await editorPage.goto(`${ADMIN_URL}/ar/review`);
      await expect(editorPage).toHaveURL(`${ADMIN_URL}/ar/machines`);
    } finally {
      await editor.close();
    }
  });
});
