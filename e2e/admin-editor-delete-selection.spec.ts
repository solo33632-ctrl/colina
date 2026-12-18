import AxeBuilder from '@axe-core/playwright';
import {
  test,
  expect,
  type Browser,
  type Locator,
  type Page,
} from '@playwright/test';
import {
  ADMIN_URL,
  ADMIN_EMAIL,
  ADMIN_PASSWORD,
  copyFor,
  loginState,
} from './admin-session';
import {
  DATABASE_URL,
  adminUserId,
  createOwnedCategory,
  createOwnedMachine,
  storedCategory,
  storedMachine,
} from './admin-editor';
import {
  accountByEmail,
  cleanupUserFixtures,
  ensureFixtureAccounts,
  userDeleteAudit,
} from './admin-users-fixture';
import { resetRateLimitBuckets, runInDbValue } from './db-fixture';

// Stage 5d: an editor's account deletion can keep or remove each machine,
// category and image separately. Fixtures are written straight to colina_test
// because the admin UI cannot hand rows to an editor, and every row carries
// `st-5d` in its slug, email or audit entity so cleanup is exact.

const TAG = 'st-5d';
const WEB_URL = process.env.WEB_URL ?? 'http://localhost:3000';
const en = copyFor('en');

const EDITOR_5D = {
  id: `e2e-${TAG}-editor`,
  email: `${TAG}-editor@example.com`,
  password: `${TAG}-editor-password-1234`,
  name: 'Stage 5d Editor',
  role: 'EDITOR' as const,
};

const slug = (suffix: string) => `${TAG}-${suffix}`;
const label = (suffix: string) => `E2E 5d ${suffix}`;
const photo = (suffix: string) =>
  `https://res.cloudinary.com/demo-cloud/image/upload/v1712345678/colina/${TAG}-${suffix}.jpg`;

const MACHINE_A_NAME = label('Machine A');
const MACHINE_A_AR = 'آلة 5د أ';
const MACHINE_B_NAME = label('Machine B');
const CATEGORY_NAME = label('Category');
const CATEGORY_MACHINE_NAME = label('Category machine');

const MACHINE_A_IMAGES = [photo('a-1'), photo('a-2'), photo('a-3')];

type AuditFixtureRow = {
  action: string;
  entity: string;
  adminUserId: string | null;
  actorEmail: string | null;
  details: unknown;
};

function auditRowsForEntities(entities: string[]): AuditFixtureRow[] {
  return (
    runInDbValue<AuditFixtureRow[]>(`
      return prisma.auditLog.findMany({
        where: { entity: { in: ${JSON.stringify(entities)} } },
        select: {
          action: true,
          entity: true,
          adminUserId: true,
          actorEmail: true,
          details: true,
        },
        orderBy: { createdAt: 'asc' },
      });
    `) ?? []
  );
}

function row(page: Page, text: string) {
  return page
    .locator('tr')
    .filter({ has: page.getByText(text, { exact: true }) });
}

function contentCard(dialog: Locator, name: string) {
  return dialog
    .locator('li')
    .filter({ has: dialog.page().getByText(name, { exact: true }) });
}

async function asAdmin(browser: Browser) {
  const state = await loginState(browser, en, ADMIN_EMAIL, ADMIN_PASSWORD);
  const context = await browser.newContext({ storageState: state });
  return { context, page: await context.newPage() };
}

async function expectNoSeriousAxeViolations(page: Page, labelText: string) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag22aa'])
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
  expect(blocking, `${labelText}: serious or critical axe violations`).toEqual(
    []
  );
}

test.describe
  .serial('editor account deletion: fine-grained content selection', () => {
  let adminId = '';

  test.beforeAll(() => {
    test.skip(!DATABASE_URL, 'DATABASE_URL is required for user fixtures');
    test.skip(!ADMIN_PASSWORD, 'ADMIN_PASSWORD env is required');

    cleanupUserFixtures(TAG);
    ensureFixtureAccounts([EDITOR_5D]);
    adminId = adminUserId(ADMIN_EMAIL);
    expect(adminId, 'seeded admin row').not.toBe('');
    resetRateLimitBuckets();

    createOwnedCategory({
      slug: slug('category'),
      nameEn: CATEGORY_NAME,
      nameAr: 'فئة 5د',
      createdById: EDITOR_5D.id,
      image: photo('category'),
      isPublished: true,
    });
    createOwnedMachine({
      slug: slug('machine-a'),
      nameEn: MACHINE_A_NAME,
      nameAr: MACHINE_A_AR,
      categorySlug: 'packaging-machines',
      createdById: EDITOR_5D.id,
      isPublished: true,
      images: MACHINE_A_IMAGES.map((url, position) => ({ url, position })),
    });
    createOwnedMachine({
      slug: slug('machine-b'),
      nameEn: MACHINE_B_NAME,
      nameAr: 'آلة 5د ب',
      categorySlug: 'packaging-machines',
      createdById: EDITOR_5D.id,
      isPublished: true,
    });
    createOwnedMachine({
      slug: slug('category-machine'),
      nameEn: CATEGORY_MACHINE_NAME,
      nameAr: 'آلة فئة 5د',
      categorySlug: slug('category'),
      createdById: EDITOR_5D.id,
      isPublished: true,
    });
  });

  test.afterAll(() => {
    cleanupUserFixtures(TAG);
  });

  test('per-user page lists the editor content and links to the delete flow', async ({
    browser,
  }) => {
    const { context, page } = await asAdmin(browser);

    await page.goto(`${ADMIN_URL}/en/users/${EDITOR_5D.id}`);
    await expect(
      page.getByText(EDITOR_5D.email, { exact: true })
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { name: "Editor's content" })
    ).toBeVisible();
    await expect(page.getByText(MACHINE_A_NAME, { exact: true })).toBeVisible();
    await expect(page.getByText(MACHINE_B_NAME, { exact: true })).toBeVisible();
    await expect(page.getByText(CATEGORY_NAME, { exact: true })).toBeVisible();
    await expect(
      page.getByText(CATEGORY_MACHINE_NAME, { exact: true })
    ).toBeVisible();

    await page.getByRole('link', { name: 'Delete editor account…' }).click();
    await expect(page).toHaveURL(
      `${ADMIN_URL}/en/users?delete=${encodeURIComponent(EDITOR_5D.id)}`
    );

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(
      dialog.getByRole('heading', {
        name: "What should happen to this editor's content?",
      })
    ).toBeVisible();

    const machineA = contentCard(dialog, MACHINE_A_NAME);
    await expect(
      machineA.getByText('Published', { exact: true })
    ).toBeVisible();
    await expect(
      machineA.getByRole('checkbox', {
        name: `Remove image 1 from ${MACHINE_A_NAME}`,
      })
    ).toBeVisible();
    await expect(
      machineA.getByRole('checkbox', {
        name: `Remove image 2 from ${MACHINE_A_NAME}`,
      })
    ).toBeVisible();
    await expect(
      machineA.getByRole('checkbox', {
        name: `Remove image 3 from ${MACHINE_A_NAME}`,
      })
    ).toBeVisible();

    // A category holding a kept machine cannot be selected for deletion.
    const category = contentCard(dialog, CATEGORY_NAME);
    await expect(
      category.getByRole('radio', { name: 'Delete' })
    ).toBeDisabled();
    await expect(
      category.getByText(
        'Cannot delete while it still contains a kept machine. Choose Delete for every machine in this category first.'
      )
    ).toBeVisible();

    // The Cloudinary promise is stated where the choice is made.
    await expect(
      dialog.getByText(
        'Removing an image only unlinks it from its machine or category. Image files in Cloudinary are never deleted.'
      )
    ).toBeVisible();

    await expectNoSeriousAxeViolations(page, 'en delete editor dialog');
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toBeHidden();

    // Arabic is RTL and has the same labelled dialog.
    await page.goto(
      `${ADMIN_URL}/ar/users?delete=${encodeURIComponent(EDITOR_5D.id)}`
    );
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    const arabicDialog = page.getByRole('dialog');
    await expect(arabicDialog).toBeVisible();
    await expect(
      arabicDialog.getByRole('heading', {
        name: 'ما الذي يجب أن يحدث لمحتوى هذا المحرر؟',
      })
    ).toBeVisible();
    await expect(
      contentCard(arabicDialog, MACHINE_A_AR).getByRole('radio', {
        name: 'إبقاء',
      })
    ).toBeChecked();
    await expectNoSeriousAxeViolations(page, 'ar delete editor dialog');
    await arabicDialog.getByRole('button', { name: 'إلغاء' }).click();
    await expect(arabicDialog).toBeHidden();

    await context.close();
  });

  test('admin keeps A without one image, deletes B, keeps category and its machine', async ({
    browser,
    request,
  }) => {
    const { context, page } = await asAdmin(browser);

    await page.goto(`${ADMIN_URL}/en/users`);
    await row(page, EDITOR_5D.email)
      .getByRole('button', {
        name: `Delete — ${EDITOR_5D.email}`,
      })
      .click();

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    const summary = dialog.getByRole('status');
    await expect(summary).toHaveText(
      'Delete 0 machines, remove 0 images, keep 3 machines, delete 0 categories, keep 1 category.'
    );

    const machineA = contentCard(dialog, MACHINE_A_NAME);
    const machineB = contentCard(dialog, MACHINE_B_NAME);
    const category = contentCard(dialog, CATEGORY_NAME);
    const categoryMachine = contentCard(dialog, CATEGORY_MACHINE_NAME);

    // Defaults: everything kept. A category with a kept machine is blocked.
    await expect(machineA.getByRole('radio', { name: 'Keep' })).toBeChecked();
    await expect(machineB.getByRole('radio', { name: 'Keep' })).toBeChecked();
    await expect(category.getByRole('radio', { name: 'Keep' })).toBeChecked();
    await expect(
      category.getByRole('radio', { name: 'Delete' })
    ).toBeDisabled();
    await expect(
      category.getByText(
        'Cannot delete while it still contains a kept machine. Choose Delete for every machine in this category first.'
      )
    ).toBeVisible();
    // Content changes require the typed email gate.
    await expect(
      dialog.getByLabel(`Type ${EDITOR_5D.email} to confirm.`)
    ).toHaveCount(0);

    // Keep A, remove exactly its first image.
    await machineA
      .getByRole('checkbox', { name: `Remove image 1 from ${MACHINE_A_NAME}` })
      .check();
    await expect(summary).toHaveText(
      'Delete 0 machines, remove 1 image, keep 3 machines, delete 0 categories, keep 1 category.'
    );

    // Delete B; keep the category and the machine inside it.
    await machineB.getByRole('radio', { name: 'Delete' }).check();
    await expect(summary).toHaveText(
      'Delete 1 machine, remove 1 image, keep 2 machines, delete 0 categories, keep 1 category.'
    );
    await expect(
      categoryMachine.getByRole('radio', { name: 'Keep' })
    ).toBeChecked();
    await expect(
      category.getByRole('radio', { name: 'Delete' })
    ).toBeDisabled();
    // Deleting a kept machine's images is no longer offered.
    await expect(
      machineB.getByRole('checkbox', {
        name: `Remove image 1 from ${MACHINE_B_NAME}`,
      })
    ).toHaveCount(0);

    const confirmEmail = dialog.getByLabel(
      `Type ${EDITOR_5D.email} to confirm.`
    );
    await expect(confirmEmail).toBeVisible();
    await confirmEmail.fill(EDITOR_5D.email);
    await dialog.getByRole('button', { name: 'Delete account' }).click();

    await expect(
      dialog.getByRole('heading', { name: 'Account deleted' })
    ).toBeVisible();
    await expect(
      dialog.getByText(
        '0 audit entries removed, 1 machine deleted, 0 categories deleted, 1 image removed.'
      )
    ).toBeVisible();
    await dialog.getByRole('button', { name: 'Close' }).click();
    await expect(dialog).toBeHidden();
    await expect(row(page, EDITOR_5D.email)).toHaveCount(0);

    // Database: account gone, A kept with two images, B removed, category and
    // its machine kept, and every kept row's owner cleared.
    expect(accountByEmail(EDITOR_5D.email)).toBeNull();
    expect(storedMachine(slug('machine-a'))).toMatchObject({
      nameEn: MACHINE_A_NAME,
      createdById: null,
      isPublished: true,
      images: [MACHINE_A_IMAGES[1], MACHINE_A_IMAGES[2]],
    });
    expect(storedMachine(slug('machine-b'))).toBeNull();
    expect(storedCategory(slug('category'))).toMatchObject({
      nameEn: CATEGORY_NAME,
      createdById: null,
      isPublished: true,
      image: photo('category'),
    });
    expect(storedMachine(slug('category-machine'))).toMatchObject({
      nameEn: CATEGORY_MACHINE_NAME,
      createdById: null,
      isPublished: true,
    });

    // Admin lists reflect the deletion and the kept rows.
    await page.goto(
      `${ADMIN_URL}/en/machines?q=${encodeURIComponent('E2E 5d')}`
    );
    await expect(row(page, MACHINE_A_NAME)).toBeVisible();
    await expect(row(page, MACHINE_B_NAME)).toHaveCount(0);
    await expect(row(page, CATEGORY_MACHINE_NAME)).toBeVisible();
    await page.goto(
      `${ADMIN_URL}/en/categories?q=${encodeURIComponent('E2E 5d')}`
    );
    await expect(row(page, CATEGORY_NAME)).toBeVisible();

    // Public lists: A is visible with its first kept image, B is gone, and
    // the kept category and its machine are still public.
    const publicMachines = await request.get(`${WEB_URL}/en/machines`);
    expect(publicMachines.status()).toBe(200);
    const publicMachinesHtml = await publicMachines.text();
    expect(publicMachinesHtml).toContain(MACHINE_A_NAME);
    expect(publicMachinesHtml).not.toContain(MACHINE_B_NAME);
    expect(publicMachinesHtml).toContain(`${TAG}-a-2`);
    expect(publicMachinesHtml).not.toContain(`${TAG}-a-1`);

    const publicMachineA = await request.get(
      `${WEB_URL}/en/machines/${slug('machine-a')}`
    );
    expect(publicMachineA.status()).toBe(200);
    const publicMachineAHtml = await publicMachineA.text();
    expect(publicMachineAHtml).toContain(MACHINE_A_NAME);
    expect(publicMachineAHtml).toContain(`${TAG}-a-2`);
    expect(publicMachineAHtml).toContain(`${TAG}-a-3`);
    expect(publicMachineAHtml).not.toContain(`${TAG}-a-1`);

    const publicCategories = await request.get(`${WEB_URL}/en/categories`);
    expect(publicCategories.status()).toBe(200);
    expect(await publicCategories.text()).toContain(CATEGORY_NAME);

    const publicCategory = await request.get(
      `${WEB_URL}/en/categories/${slug('category')}`
    );
    expect(publicCategory.status()).toBe(200);
    expect(await publicCategory.text()).toContain(CATEGORY_MACHINE_NAME);

    // Audit rows: one per removed image / machine plus the USER_DELETE row
    // (always kept even in mode A), nothing for the kept category/machine.
    const entities = [
      `AdminUser:${EDITOR_5D.id}`,
      `Machine:${slug('machine-a')}`,
      `Machine:${slug('machine-b')}`,
      `Machine:${slug('category-machine')}`,
      `MachineCategory:${slug('category')}`,
    ];
    const auditRows = auditRowsForEntities(entities);
    expect(
      auditRows.map((entry) => ({ action: entry.action, entity: entry.entity }))
    ).toEqual([
      {
        action: 'MACHINE_IMAGE_REMOVE',
        entity: `Machine:${slug('machine-a')}`,
      },
      { action: 'MACHINE_DELETE', entity: `Machine:${slug('machine-b')}` },
      { action: 'USER_DELETE', entity: `AdminUser:${EDITOR_5D.id}` },
    ]);
    for (const entry of auditRows) {
      expect(entry.adminUserId).toBe(adminId);
    }
    const imageRemove = auditRows.find(
      (entry) => entry.action === 'MACHINE_IMAGE_REMOVE'
    );
    const imageRemoveJson = JSON.stringify(imageRemove?.details);
    expect(imageRemoveJson).toContain(MACHINE_A_NAME);
    expect(imageRemoveJson).toContain('"images"');
    // Only names and counts: never image URLs or account personal data.
    expect(imageRemoveJson).not.toContain(MACHINE_A_IMAGES[0]);
    expect(imageRemoveJson).not.toContain(EDITOR_5D.email);

    const deletion = userDeleteAudit(EDITOR_5D.id);
    expect(deletion).toMatchObject({
      action: 'USER_DELETE',
      actorEmail: ADMIN_EMAIL,
      adminUserId: adminId,
    });
    const deletionDetails = deletion?.details as {
      changes?: { field: string; from: unknown }[];
    };
    const fields = Object.fromEntries(
      (deletionDetails?.changes ?? []).map((change) => [
        change.field,
        change.from,
      ])
    );
    expect(fields).toMatchObject({
      email: EDITOR_5D.email,
      mode: 'account',
      auditRows: 0,
      machines: 1,
      categories: 0,
      images: 1,
    });

    // The audit log page renders all three entries.
    await page.goto(`${ADMIN_URL}/en/audit-log?q=${TAG}`);
    await expect(
      page.getByText(`Removed images from machine ${MACHINE_A_NAME}`, {
        exact: true,
      })
    ).toBeVisible();
    await expect(
      page.getByText(`Deleted machine ${MACHINE_B_NAME}`, { exact: true })
    ).toBeVisible();
    await expect(
      page.getByText(`Deleted admin account ${EDITOR_5D.email}`, {
        exact: true,
      })
    ).toBeVisible();

    await context.close();
  });
});
