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

// Stage 6a: the authenticated shell's design contract. The reference look is
// soft and warm, but the shell still has to stay inside the viewport in both
// directions, keep the sidebar's current-section signal visible, and keep the
// existing mobile drawer and logout behaviour.

const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag22aa'] as const;

const NAV_LABEL = {
  en: 'Admin sections',
  ar: 'أقسام لوحة التحكم',
} as const;

const VIEWPORTS = [
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1280, height: 900 },
] as const;

let session: StorageState | null = null;

async function signedInPage(
  browser: Browser,
  viewport: { width: number; height: number }
) {
  if (!session) {
    throw new Error('The admin session was not created');
  }
  const context = await browser.newContext({
    storageState: session,
    viewport,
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

async function expectNoSeriousAxeViolations(page: Page, label: string) {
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

// The logout control is a client component. A click before React hydrates is
// lost, so wait for the fiber marker on that exact button rather than using a
// fixed delay.
async function waitForHydratedButton(page: Page, selector: string) {
  await page.waitForFunction((target) => {
    const button = document.querySelector(target);
    if (!button) {
      return false;
    }
    return Object.getOwnPropertyNames(button).some((key) =>
      key.startsWith('__reactFiber$')
    );
  }, selector);
}

test.beforeAll(async ({ browser }) => {
  session = await loginState(
    browser,
    copyFor('en'),
    ADMIN_EMAIL,
    ADMIN_PASSWORD
  );
});

for (const locale of ['en', 'ar'] as const) {
  test(`${locale}: the current section is the brand-gradient sidebar item`, async ({
    browser,
  }) => {
    const { context, page } = await signedInPage(browser, {
      width: 1280,
      height: 900,
    });
    try {
      await page.goto(`${ADMIN_URL}/${locale}/machines`);

      const nav = page.locator(
        `nav[aria-label="${NAV_LABEL[locale]}"]:visible`
      );
      await expect(nav).toBeVisible();

      const current = nav.locator('[aria-current="page"]');
      await expect(current).toHaveCount(1);
      await expect(current).toHaveText(locale === 'ar' ? 'الآلات' : 'Machines');

      const style = await current.evaluate((element) => {
        const computed = getComputedStyle(element);
        return {
          backgroundImage: computed.backgroundImage,
          color: computed.color,
          borderRadius: computed.borderRadius,
        };
      });

      expect(style.backgroundImage).toContain('linear-gradient');
      expect(style.color).toBe('rgb(255, 255, 255)');
      expect(style.borderRadius).toBe('12px');
    } finally {
      await context.close();
    }
  });

  test(`${locale}: the sidebar user card shows identity, role and logout`, async ({
    browser,
  }) => {
    const { context, page } = await signedInPage(browser, {
      width: 1280,
      height: 900,
    });
    try {
      await page.goto(`${ADMIN_URL}/${locale}`);

      const card = page.locator('[data-testid="sidebar-user-card"]:visible');
      await expect(card).toBeVisible();
      await expect(card).toContainText(ADMIN_EMAIL);
      await expect(card).toContainText(
        locale === 'ar' ? 'مدير عام' : 'Super admin'
      );

      const logout = card.getByRole('button', {
        name: locale === 'ar' ? 'تسجيل الخروج' : 'Log out',
        exact: true,
      });
      await expect(logout).toBeVisible();
    } finally {
      await context.close();
    }
  });
}

test('the sidebar uses a thin scrollbar and opens with the active item visible', async ({
  browser,
}) => {
  const { context, page } = await signedInPage(browser, {
    width: 1280,
    height: 600,
  });
  try {
    // Insights sits low enough that the nav has to scroll at this height.
    await page.goto(`${ADMIN_URL}/en/insights`);

    const nav = page.locator('nav[aria-label="Admin sections"]:visible');
    await expect(nav).toBeVisible();
    const scrollbar = await nav.evaluate((element) => {
      const computed = getComputedStyle(element);
      return {
        width: computed.scrollbarWidth,
        color: computed.scrollbarColor,
      };
    });
    expect(scrollbar.width).toBe('thin');
    expect(scrollbar.color).toMatch(/^rgb\(.+ rgba\(0, 0, 0, 0\)$/);

    const active = nav.locator('[aria-current="page"]');
    await expect(active).toHaveText('Insights');
    // The scroll happens in an effect after hydration; the server-rendered
    // active item is visible immediately, so wait for the effect rather than
    // reading the position on the first paint.
    await expect
      .poll(() => nav.evaluate((element) => element.scrollTop))
      .toBeGreaterThan(0);
    const placement = await active.evaluate((element) => {
      const list = element.closest('nav');
      if (!list) {
        return null;
      }
      const listRect = list.getBoundingClientRect();
      const activeRect = element.getBoundingClientRect();
      return {
        scrollTop: list.scrollTop,
        within:
          activeRect.top >= listRect.top &&
          activeRect.bottom <= listRect.bottom,
      };
    });
    expect(placement).not.toBeNull();
    expect(placement!.scrollTop).toBeGreaterThan(0);
    expect(placement!.within, 'the active item is scrolled into view').toBe(
      true
    );
  } finally {
    await context.close();
  }
});

test('logout from the user card returns to the locale login page', async ({
  browser,
}) => {
  const { context, page } = await signedInPage(browser, {
    width: 1280,
    height: 900,
  });
  try {
    await page.goto(`${ADMIN_URL}/en`);

    const logout = page
      .locator('[data-testid="sidebar-user-card"]:visible')
      .getByRole('button', { name: 'Log out', exact: true });
    await expect(logout).toBeVisible();
    await waitForHydratedButton(
      page,
      '[data-testid="sidebar-user-card"] button'
    );

    await logout.click();
    await expect(page).toHaveURL(`${ADMIN_URL}/en/login`);
    await expect(
      page.getByRole('heading', { name: 'Log in', exact: true })
    ).toBeVisible();
  } finally {
    await context.close();
  }
});

for (const locale of ['en', 'ar'] as const) {
  test(`${locale}: the shell does not overflow at 390, 768 or 1280px`, async ({
    browser,
  }) => {
    if (!session) {
      throw new Error('The admin session was not created');
    }

    for (const viewport of VIEWPORTS) {
      const context = await browser.newContext({
        storageState: session,
        viewport,
      });
      const page = await context.newPage();
      try {
        for (const path of ['', '/machines']) {
          await page.goto(`${ADMIN_URL}/${locale}${path}`);
          await expect(page.locator('main#main-content')).toBeVisible();
          await expectNoHorizontalOverflow(
            page,
            `${locale} ${path || '/'} at ${viewport.width}px`
          );
        }
      } finally {
        await context.close();
      }
    }
  });
}

for (const target of [
  { name: 'dashboard', path: '' },
  { name: 'machines list', path: '/machines' },
] as const) {
  test(`axe is clean on the ${target.name}`, async ({ browser }) => {
    const { context, page } = await signedInPage(browser, {
      width: 1280,
      height: 900,
    });
    try {
      await page.goto(`${ADMIN_URL}/en${target.path}`);
      await expect(page.locator('main#main-content')).toBeVisible();
      await expectNoSeriousAxeViolations(page, target.name);
    } finally {
      await context.close();
    }
  });
}

test('the mobile drawer opens, closes with Escape and returns focus', async ({
  browser,
}) => {
  const { context, page } = await signedInPage(browser, {
    width: 390,
    height: 844,
  });
  try {
    await page.goto(`${ADMIN_URL}/en/machines`);

    const trigger = page.getByRole('button', {
      name: 'Open navigation menu',
      exact: true,
    });
    await expect(trigger).toBeVisible();
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');

    await trigger.click();

    const drawer = page.locator('#admin-sidebar-drawer');
    const close = drawer.getByRole('button', {
      name: 'Close navigation menu',
      exact: true,
    });
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await expect(drawer).not.toHaveAttribute('inert');
    await expect(close).toBeFocused();

    const nav = drawer.locator('nav[aria-label="Admin sections"]');
    await expect(nav).toBeVisible();
    await expect(nav.locator('[aria-current="page"]')).toHaveText('Machines');

    await page.keyboard.press('Escape');

    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await expect(drawer).toHaveAttribute('inert');
    await expect(trigger).toBeFocused();
  } finally {
    await context.close();
  }
});
