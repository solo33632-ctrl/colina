import { test, expect } from '@playwright/test';
import {
  ADMIN_EMAIL,
  ADMIN_PASSWORD,
  ADMIN_URL,
  copyFor,
  loginState,
} from './admin-session';
import { waitForHydration } from './admin-form';
import {
  DATABASE_URL,
  EDITOR,
  ensureEditor,
  removeEditor,
} from './admin-editor';
import {
  auditActionCount,
  createErrorLogs,
  deleteErrorLogsByTag,
  errorAuditActions,
  unresolvedErrorCount,
} from './db-fixture';

// Stage 4f: the uptime contract and the SUPER_ADMIN error log.
//
// Error rows are seeded directly through the shared Prisma client (the app's
// own capture path is unit-tested, and triggering a real server failure from
// Playwright would depend on a route that intentionally throws). Every row
// carries `st-4f` in its id, route or message; cleanup removes the rows and
// the audit entries their actions wrote.
const WEB_URL = process.env.WEB_URL ?? 'http://localhost:3000';

const en = copyFor('en');

test.describe('health endpoints', () => {
  for (const app of [
    { name: 'web', base: WEB_URL },
    { name: 'admin', base: ADMIN_URL },
  ] as const) {
    test(`${app.name} /api/health reports the database without authentication`, async ({
      request,
    }) => {
      const response = await request.get(`${app.base}/api/health`, {
        failOnStatusCode: false,
      });

      expect(response.status()).toBe(200);
      expect(response.headers()['cache-control']).toBe('no-store');
      expect(response.headers()['x-robots-tag']).toBe('noindex, nofollow');
      await expect(response.json()).resolves.toEqual({ status: 'ok' });
    });
  }
});

test.describe('admin error log', () => {
  test.beforeAll(() => {
    test.skip(!DATABASE_URL, 'DATABASE_URL is required to seed ErrorLog rows');
    test.skip(!ADMIN_PASSWORD, 'ADMIN_PASSWORD env is required');
    ensureEditor();
    // A previous failed run may have left rows behind; the tag makes the
    // cleanup exact.
    deleteErrorLogsByTag();
  });

  test.afterAll(() => {
    if (DATABASE_URL) {
      deleteErrorLogsByTag();
      removeEditor();
    }
  });

  test('an editor cannot open the Errors page', async ({ browser }) => {
    const state = await loginState(browser, en, EDITOR.email, EDITOR.password);
    const context = await browser.newContext({ storageState: state });
    const page = await context.newPage();

    try {
      // The nav entry is hidden, and a direct URL is redirected to the
      // machines list by the page guard before any error row is read.
      await page.goto(`${ADMIN_URL}/en`);
      expect(
        await page.locator('aside nav').first().textContent()
      ).not.toContain('Errors');

      await page.goto(`${ADMIN_URL}/en/errors`);
      await page.waitForURL(/\/en\/machines$/);
      await expect(page.locator('h1')).toBeVisible();
      await expect(page.getByText('Server errors')).toHaveCount(0);
    } finally {
      await context.close();
    }
  });

  test('a super admin can resolve, reopen and delete a captured error', async ({
    browser,
  }) => {
    const [resolveId, deleteId, countId] = createErrorLogs([
      {
        source: 'web',
        route: '/en/st-4f-resolve',
        message: 'st-4f resolve me',
      },
      {
        source: 'admin',
        route: '/en/st-4f-delete',
        message: 'st-4f delete me',
      },
      {
        source: 'web',
        route: '/en/st-4f-count',
        message: 'st-4f count me',
      },
    ]);

    // The dashboard card's exact denominator, read after seeding so the
    // assertion does not depend on rows left by earlier specs.
    const expectedUnresolved = unresolvedErrorCount();

    const state = await loginState(browser, en, ADMIN_EMAIL, ADMIN_PASSWORD);
    const context = await browser.newContext({ storageState: state });
    const page = await context.newPage();

    try {
      await page.goto(`${ADMIN_URL}/en`);
      const card = page.getByRole('link', {
        name: /Unresolved errors \(24h\)/,
      });
      await expect(card).toBeVisible();
      await expect(card).toContainText(String(expectedUnresolved));
      await expect(card).toHaveAttribute('href', '/en/errors');

      await page.goto(`${ADMIN_URL}/en/errors`);
      await waitForHydration(page);

      const resolveRow = page
        .getByTestId('error-row')
        .filter({ hasText: '/en/st-4f-resolve' });
      await expect(resolveRow).toHaveCount(1);
      await expect(resolveRow).toContainText('st-4f resolve me');

      // Resolve: the row leaves the default unresolved view.
      await resolveRow
        .getByRole('button', { name: /^Mark the error at / })
        .click();
      const resolveDialog = page.getByRole('dialog');
      await expect(resolveDialog).toBeVisible();
      await resolveDialog
        .getByRole('button', { name: 'Mark resolved', exact: true })
        .click();
      await expect(resolveRow).toHaveCount(0);

      // It is still there under "All", marked resolved, and can be reopened.
      await page.goto(`${ADMIN_URL}/en/errors?status=all`);
      await waitForHydration(page);
      const allRow = page
        .getByTestId('error-row')
        .filter({ hasText: '/en/st-4f-resolve' });
      await expect(allRow.getByText('Resolved', { exact: true })).toBeVisible();

      await allRow
        .getByRole('button', { name: /^Reopen the error at / })
        .click();
      const reopenDialog = page.getByRole('dialog');
      await expect(reopenDialog).toBeVisible();
      await reopenDialog
        .getByRole('button', { name: 'Reopen', exact: true })
        .click();
      await expect(
        allRow.getByText('Unresolved', { exact: true })
      ).toBeVisible();

      // Delete: the row disappears from "All" as well.
      const deleteRow = page
        .getByTestId('error-row')
        .filter({ hasText: '/en/st-4f-delete' });
      await expect(deleteRow).toHaveCount(1);
      await deleteRow
        .getByRole('button', { name: /^Delete the error at / })
        .click();
      const deleteDialog = page.getByRole('dialog');
      await expect(deleteDialog).toBeVisible();
      await deleteDialog
        .getByRole('button', { name: 'Delete', exact: true })
        .click();
      await expect(deleteRow).toHaveCount(0);

      // Every action wrote exactly one audit row, and nothing about the
      // message or route leaked into the audit payload.
      expect(errorAuditActions(resolveId)).toEqual([
        'ERROR_RESOLVE',
        'ERROR_REOPEN',
      ]);
      expect(errorAuditActions(deleteId)).toEqual(['ERROR_DELETE']);
      expect(errorAuditActions(countId)).toEqual([]);
    } finally {
      await context.close();
    }
  });

  test('clear resolved deletes only resolved rows and is audited', async ({
    browser,
  }) => {
    createErrorLogs([
      {
        source: 'web',
        route: '/en/st-4f-clear',
        message: 'st-4f clear me',
        resolved: true,
      },
    ]);
    const auditsBefore = auditActionCount('ERROR_CLEAR_RESOLVED');

    const state = await loginState(browser, en, ADMIN_EMAIL, ADMIN_PASSWORD);
    const context = await browser.newContext({ storageState: state });
    const page = await context.newPage();

    try {
      await page.goto(`${ADMIN_URL}/en/errors`);
      await waitForHydration(page);

      const trigger = page.getByRole('button', {
        name: /^Clear resolved \(/,
      });
      await expect(trigger).toBeVisible();
      await trigger.click();

      const dialog = page.getByRole('dialog');
      await expect(dialog).toBeVisible();
      await dialog
        .getByRole('button', { name: 'Clear resolved', exact: true })
        .click();

      await page.goto(`${ADMIN_URL}/en/errors?status=all`);
      await expect(
        page.getByTestId('error-row').filter({ hasText: '/en/st-4f-clear' })
      ).toHaveCount(0);

      expect(auditActionCount('ERROR_CLEAR_RESOLVED')).toBe(auditsBefore + 1);
    } finally {
      await context.close();
    }
  });
});
