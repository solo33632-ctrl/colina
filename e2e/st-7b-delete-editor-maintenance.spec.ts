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
  MAINTENANCE_FIXTURE_TAG,
  adminUserId,
  auditRowsFor,
  createOwnedMaintenanceCategory,
  createOwnedMaintenanceShowcase,
  deleteEditorFixtures,
  storedMaintenanceCategory,
  storedMaintenanceShowcase,
} from './admin-editor';
import {
  accountByEmail,
  cleanupUserFixtures,
  ensureFixtureAccounts,
  userDeleteAudit,
} from './admin-users-fixture';
import { resetRateLimitBuckets } from './db-fixture';

const en = copyFor('en');

// Stage 7b: deleting an editor who owns maintenance content keeps the same
// per-item Keep/Delete safety rules as catalogue content. A kept maintenance
// machine blocks deleting its category; switching it to Delete unlocks the
// category, and the kept row is handed on with no owner.

const STAMP = `${MAINTENANCE_FIXTURE_TAG}-del-${Date.now().toString(36)}`;
const label = (suffix: string) => `E2E 7b ${STAMP} ${suffix}`;
const photo = (suffix: string) =>
  `https://res.cloudinary.com/demo-cloud/image/upload/v1712345678/colina/${STAMP}-${suffix}.jpg`;

const EDITOR_7B = {
  id: `e2e-${STAMP}-editor`,
  email: `${STAMP}-editor@example.com`,
  password: `${STAMP}-editor-password-1234`,
  name: 'Stage 7b Editor',
  role: 'EDITOR' as const,
};

const CATEGORY_SLUG = `${STAMP}-category`;
const CATEGORY_NAME = label('Maintenance category');
const MACHINE_NAME = label('Maintenance machine');
const KEPT_MACHINE_NAME = label('Kept maintenance machine');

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

test.describe('editor account deletion: maintenance content plan', () => {
  let adminId = '';
  let machineId = '';
  let keptMachineId = '';

  test.beforeAll(() => {
    test.skip(!DATABASE_URL, 'DATABASE_URL is required for user fixtures');
    test.skip(!ADMIN_PASSWORD, 'ADMIN_PASSWORD env is required');

    cleanupUserFixtures(STAMP);
    deleteEditorFixtures(STAMP);
    ensureFixtureAccounts([EDITOR_7B]);
    adminId = adminUserId(ADMIN_EMAIL);
    resetRateLimitBuckets();

    createOwnedMaintenanceCategory({
      slug: CATEGORY_SLUG,
      nameEn: CATEGORY_NAME,
      nameAr: `فئة صيانة ${STAMP}`,
      createdById: EDITOR_7B.id,
      isPublished: false,
    });
    machineId = createOwnedMaintenanceShowcase({
      nameEn: MACHINE_NAME,
      nameAr: `ماكينة صيانة ${STAMP}`,
      categorySlug: CATEGORY_SLUG,
      createdById: EDITOR_7B.id,
      beforeImageUrl: photo('machine-before'),
      afterImageUrl: photo('machine-after'),
      isPublished: false,
    });
    // A second owned maintenance machine stays kept, so the account deletion
    // must hand it to the site owner with createdById cleared (SetNull).
    keptMachineId = createOwnedMaintenanceShowcase({
      nameEn: KEPT_MACHINE_NAME,
      nameAr: `ماكينة محفوظة ${STAMP}`,
      categorySlug: null,
      createdById: EDITOR_7B.id,
      beforeImageUrl: photo('kept-before'),
      afterImageUrl: photo('kept-after'),
      isPublished: false,
    });
  });

  test.afterAll(() => {
    deleteEditorFixtures(STAMP);
    cleanupUserFixtures(STAMP);
  });

  test('kept maintenance machine blocks its category; deleting both frees the account', async ({
    browser,
  }) => {
    test.setTimeout(180_000);
    const { context, page } = await asAdmin(browser);

    await page.goto(`${ADMIN_URL}/en/users`);
    await row(page, EDITOR_7B.email)
      .getByRole('button', { name: `Delete — ${EDITOR_7B.email}` })
      .click();

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    const summary = dialog.getByRole('status');
    await expect(summary).toHaveText(
      'Delete 0 machines, remove 0 images, keep 0 machines. Maintenance: delete 0 maintenance machines, keep 2 maintenance machines, delete 0 maintenance categories, keep 1 maintenance category.'
    );

    const machine = contentCard(dialog, MACHINE_NAME);
    const keptMachine = contentCard(dialog, KEPT_MACHINE_NAME);
    const category = contentCard(dialog, CATEGORY_NAME);

    // Defaults keep everything; the category cannot be deleted while its
    // machine is kept.
    await expect(machine.getByRole('radio', { name: 'Keep' })).toBeChecked();
    await expect(
      keptMachine.getByRole('radio', { name: 'Keep' })
    ).toBeChecked();
    await expect(category.getByRole('radio', { name: 'Keep' })).toBeChecked();
    await expect(
      category.getByRole('radio', { name: 'Delete' })
    ).toBeDisabled();
    await expect(
      category.getByText(
        'Cannot delete while it still contains a kept maintenance machine. Choose Delete for every maintenance machine in this category first.'
      )
    ).toBeVisible();

    // Switching the machine to Delete unlocks the category.
    await machine.getByRole('radio', { name: 'Delete' }).check();
    await expect(summary).toHaveText(
      'Delete 0 machines, remove 0 images, keep 0 machines. Maintenance: delete 1 maintenance machine, keep 1 maintenance machine, delete 0 maintenance categories, keep 1 maintenance category.'
    );
    await expect(
      category.getByRole('radio', { name: 'Delete' })
    ).toBeEnabled();
    await expect(
      category.getByText(
        'Cannot delete while it still contains a kept maintenance machine. Choose Delete for every maintenance machine in this category first.'
      )
    ).toHaveCount(0);

    // Delete the now-empty category too; the separate kept machine stays.
    await category.getByRole('radio', { name: 'Delete' }).check();
    await expect(summary).toHaveText(
      'Delete 0 machines, remove 0 images, keep 0 machines. Maintenance: delete 1 maintenance machine, keep 1 maintenance machine, delete 1 maintenance category, keep 0 maintenance categories.'
    );
    await expect(
      keptMachine.getByRole('radio', { name: 'Keep' })
    ).toBeChecked();

    const confirmEmail = dialog.getByLabel(
      `Type ${EDITOR_7B.email} to confirm.`
    );
    await confirmEmail.fill(EDITOR_7B.email);
    await dialog.getByRole('button', { name: 'Delete account' }).click();

    await expect(
      dialog.getByRole('heading', { name: 'Account deleted' })
    ).toBeVisible();
    await expect(
      dialog.getByText(
        '0 audit entries removed, 0 machines deleted, 0 categories deleted, 0 images removed.'
      )
    ).toBeVisible();
    await expect(
      dialog.getByText(
        '1 maintenance machine deleted, 1 maintenance category deleted.'
      )
    ).toBeVisible();
    await expect(dialog.getByText('Deletion failed. Try again.')).toHaveCount(0);
    await dialog.getByRole('button', { name: 'Close' }).click();

    // Editor account is gone.
    expect(accountByEmail(EDITOR_7B.email)).toBeNull();

    // Deleted machine + category are gone; the kept machine survives with no
    // owner (the FK is SetNull, so no foreign-key failure).
    expect(storedMaintenanceCategory(CATEGORY_SLUG)).toBeNull();
    expect(storedMaintenanceShowcase(machineId)).toBeNull();
    expect(storedMaintenanceShowcase(keptMachineId)).toMatchObject({
      nameEn: KEPT_MACHINE_NAME,
      createdById: null,
      isPublished: false,
    });

    // Audit rows exist for the account deletion and the maintenance deletes.
    expect(userDeleteAudit(EDITOR_7B.id)).toMatchObject({
      action: 'USER_DELETE',
      entity: `AdminUser:${EDITOR_7B.id}`,
    });
    const maintenanceAudits = auditRowsFor([
      `MaintenanceCategory:${CATEGORY_SLUG}`,
      `MaintenanceShowcase:${machineId}`,
    ]);
    expect(maintenanceAudits).toContainEqual({
      action: 'MAINTENANCE_CATEGORY_DELETE',
      entity: `MaintenanceCategory:${CATEGORY_SLUG}`,
      adminUserId: adminId,
    });
    expect(maintenanceAudits).toContainEqual({
      action: 'MAINTENANCE_SHOWCASE_DELETE',
      entity: `MaintenanceShowcase:${machineId}`,
      adminUserId: adminId,
    });

    await context.close();
  });
});
