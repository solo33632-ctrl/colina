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
  createAuditLogs,
  createCategory,
  createContactLeads,
  createMachine,
  createMaintenanceCategory,
  createMaintenanceLeads,
  createPartners,
  createShowcase,
  deleteAuditLogsByTag,
  deleteLeadsByTag,
  deletePartnersByTag,
  photoOf,
} from './db-fixture';

// Stage A11Y-admin: the audited admin pages, checked with the same axe tag
// set as the public-site stage. Every row this spec creates carries TAG in
// its slug, name, entity or details so cleanup is exact.
const TAG = 'st-a11y';
const STAMP = `${TAG}-${Date.now().toString(36)}`;

const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag22aa'] as const;

const EN_PAGES = [
  { name: 'dashboard', path: '' },
  { name: 'machines', path: '/machines' },
  { name: 'categories', path: '/categories' },
  { name: 'leads', path: '/leads' },
  { name: 'users', path: '/users' },
  { name: 'settings', path: '/settings' },
  { name: 'audit log', path: `/audit-log?q=${TAG}` },
  { name: 'partners', path: '/partners' },
  { name: 'maintenance categories', path: '/maintenance-categories' },
  { name: 'maintenance showcase', path: '/maintenance-showcase' },
] as const;

const AR_PAGES = [
  { name: 'dashboard', path: '' },
  { name: 'users', path: '/users' },
  { name: 'machines', path: '/machines' },
] as const;

let session: StorageState | null = null;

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

/** Fixture content for the list pages and one audit entry with change details. */
function seedFixtures() {
  cleanupA11yFixtures();

  const categorySlug = `${TAG}-category-${STAMP}`;
  createCategory({
    slug: categorySlug,
    nameEn: `A11y admin category ${STAMP}`,
    nameAr: `فئة إدارة الوصول ${STAMP}`,
    descriptionEn: 'Accessibility fixture category.',
    descriptionAr: 'فئة اختبار الوصول.',
  });
  createMachine({
    slug: `${TAG}-machine-${STAMP}`,
    nameEn: `A11y admin machine ${STAMP}`,
    nameAr: `آلة إدارة الوصول ${STAMP}`,
    shortDescriptionEn: 'Accessibility fixture machine.',
    shortDescriptionAr: 'آلة اختبار الوصول.',
    categorySlug,
  });

  createMaintenanceCategory({
    slug: `${TAG}-maintenance-${STAMP}`,
    nameEn: `A11y maintenance category ${STAMP}`,
    nameAr: `فئة صيانة الوصول ${STAMP}`,
  });
  createShowcase({
    nameEn: `A11y showcase ${STAMP}`,
    nameAr: `عرض الوصول ${STAMP}`,
    categorySlug: `${TAG}-maintenance-${STAMP}`,
  });

  createPartners([
    {
      nameEn: `A11y partner ${STAMP}`,
      nameAr: `شريك الوصول ${STAMP}`,
      logo: photoOf(320, 160),
    },
  ]);

  createContactLeads([
    {
      name: `A11y contact lead ${TAG}`,
      email: 'a11y-contact@example.com',
      message: 'Accessibility fixture contact message.',
    },
  ]);
  createMaintenanceLeads([
    {
      name: `A11y maintenance lead ${TAG}`,
      company: 'A11y fixture company',
      email: 'a11y-maintenance@example.com',
      phone: '+966500000000',
      message: 'Accessibility fixture maintenance request.',
    },
  ]);

  createAuditLogs([
    {
      action: 'PARTNER_UPDATE',
      entity: `Partner:${STAMP}`,
      adminEmail: ADMIN_EMAIL,
      details: {
        changes: [
          {
            field: 'nameEn',
            labelKey: 'nameEn',
            type: 'text',
            from: `Old partner ${STAMP}`,
            to: `A11y partner ${STAMP}`,
          },
        ],
        label: {
          en: `A11y partner ${STAMP}`,
          ar: `شريك الوصول ${STAMP}`,
        },
        search: `${TAG} a11y partner ${STAMP}`.toLowerCase(),
      },
    },
  ]);
}

function cleanupA11yFixtures() {
  deleteAuditLogsByTag(TAG);
  deleteLeadsByTag(TAG);
  deletePartnersByTag(TAG);
  cleanupFixtures(TAG);
}

/**
 * Runs axe with the WCAG 2.2 AA tag set and returns only serious and critical
 * findings, the threshold the audit used for the public site.
 */
async function expectNoSeriousAxeViolations(
  page: Page,
  label: string
): Promise<void> {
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

test.describe('admin accessibility', () => {
  test.skip(!ADMIN_PASSWORD, 'ADMIN_PASSWORD env is required');

  test.beforeAll(async ({ browser }) => {
    if (!ADMIN_PASSWORD) {
      return;
    }
    session = await loginState(
      browser,
      copyFor('en'),
      ADMIN_EMAIL,
      ADMIN_PASSWORD
    );
    seedFixtures();
  });

  test.afterAll(() => {
    if (!ADMIN_PASSWORD) {
      return;
    }
    cleanupA11yFixtures();
  });

  for (const target of EN_PAGES) {
    test(`en ${target.name} has no serious or critical axe violations`, async ({
      browser,
    }) => {
      const { context, page } = await signedInPage(browser);
      try {
        await page.goto(`${ADMIN_URL}/en${target.path}`);
        await expect(page.getByRole('main')).toBeVisible();
        await page.waitForLoadState('networkidle');

        if (target.name === 'audit log') {
          const details = page.getByTestId('audit-details');
          await expect(details).toHaveCount(1);
          await details.locator('summary').click();
          await expect(
            page.getByRole('table', {
              name: /Change details for Partner/,
            })
          ).toBeVisible();
        }

        await expectNoSeriousAxeViolations(page, `en ${target.name}`);
      } finally {
        await context.close();
      }
    });
  }

  for (const target of AR_PAGES) {
    test(`ar ${target.name} has no serious or critical axe violations`, async ({
      browser,
    }) => {
      const { context, page } = await signedInPage(browser);
      try {
        await page.goto(`${ADMIN_URL}/ar${target.path}`);
        await expect(page.getByRole('main')).toBeVisible();
        await page.waitForLoadState('networkidle');
        await expectNoSeriousAxeViolations(page, `ar ${target.name}`);
      } finally {
        await context.close();
      }
    });
  }

  test('the skip link is the first Tab stop and focuses main', async ({
    browser,
  }) => {
    const { context, page } = await signedInPage(browser);
    try {
      await page.goto(`${ADMIN_URL}/en`);
      await page.keyboard.press('Tab');

      const skipLink = page.locator('a[href="#main-content"]');
      await expect(skipLink).toBeFocused();
      await expect(skipLink).toBeVisible();
      await expect(skipLink).toHaveText('Skip to main content');

      await page.keyboard.press('Enter');
      await expect(page.locator('main#main-content')).toBeFocused();
    } finally {
      await context.close();
    }
  });

  test('the delete-machine dialog keeps focus inside and restores it on Escape', async ({
    browser,
  }) => {
    const { context, page } = await signedInPage(browser);
    try {
      await page.goto(`${ADMIN_URL}/en/machines?q=${encodeURIComponent(TAG)}`);
      const row = page.locator('tr', {
        hasText: `A11y admin machine ${STAMP}`,
      });
      await expect(row).toHaveCount(1);
      const trigger = row.getByRole('button', { name: /^Delete / });
      await trigger.click();

      const dialog = page.getByRole('dialog');
      await expect(dialog).toBeVisible();
      await expect(dialog).toHaveAccessibleName('Delete');
      expect(
        await page.evaluate(
          () => document.activeElement?.closest('dialog') !== null
        ),
        'focus moved into the dialog'
      ).toBe(true);

      // The native modal keeps Tab inside; six stops cross every control.
      for (let index = 0; index < 6; index += 1) {
        await page.keyboard.press('Tab');
        expect(
          await page.evaluate(
            () => document.activeElement?.closest('dialog') !== null
          ),
          `focus stayed inside after Tab ${index + 1}`
        ).toBe(true);
      }

      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
      await expect(trigger).toBeFocused();
    } finally {
      await context.close();
    }
  });
});
