import AxeBuilder from '@axe-core/playwright';
import { test, expect, type Page } from '@playwright/test';
import {
  ADMIN_EMAIL,
  ADMIN_PASSWORD,
  ADMIN_URL,
  copyFor,
  loginState,
} from './admin-session';
import { waitForHydration } from './admin-form';

// Stage 5b2: the auth card is a visual shell around unchanged auth behaviour.
// These tests pin the design contract, the English-only policy, the redirects,
// the WCAG 2.2 AA threshold and the contrast of every label on the textured
// brand gradient.

const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag22aa'] as const;

const EN = {
  brand: 'Colina Admin',
  brandTitle: 'Colina admin panel',
  capabilities: [
    'Machines',
    'Categories',
    'Customer requests',
    'Maintenance services',
  ],
  heading: 'Log in',
  email: 'Email',
  password: 'Password',
  showPassword: 'Show password',
  hidePassword: 'Hide password',
  submit: 'Log in',
  forgotHeading: 'Forgot password',
  resetHeading: 'Reset password',
} as const;

const AUTH_PAGES = [
  { name: 'login', path: '/login', heading: EN.heading },
  {
    name: 'forgot password',
    path: '/forgot-password',
    heading: EN.forgotHeading,
  },
  {
    name: 'reset password',
    path: '/reset-password?token=design-e2e-token',
    heading: EN.resetHeading,
  },
] as const;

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

// Samples the lightest possible gradient colour behind each visible label,
// then composites the 9% white dot pattern on top. The gradient runs from the
// top-left to the bottom-right corner, so for any point the real projection
// is between min(x/W, y/H) and max(x/W, y/H); using the minimum understates
// the darkness, which makes this a conservative check. The radial glow is
// confined to the top corner, away from every label.
async function minTextContrast(page: Page, label: string) {
  const result = await page
    .getByTestId('auth-brand-panel')
    .evaluate((panel) => {
      const panelRect = panel.getBoundingClientRect();
      const backgroundImage = getComputedStyle(panel).backgroundImage;
      const colors = [...backgroundImage.matchAll(/rgba?\(([^)]+)\)/g)].map(
        (match) =>
          match[1]
            .split(/[,\s/]+/)
            .filter(Boolean)
            .slice(0, 3)
            .map(Number)
      );
      const stops =
        colors.length === 3
          ? [0, 0.5, 1]
          : colors.map((_, index) => index / (colors.length - 1));

      const linear = (channel: number) => {
        const value = channel / 255;
        return value <= 0.04045
          ? value / 12.92
          : ((value + 0.055) / 1.055) ** 2.4;
      };
      const luminance = ([red, green, blue]: number[]) =>
        0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue);
      const contrastWithWhite = (color: number[]) =>
        1.05 / (luminance(color) + 0.05);

      const colorAt = (position: number) => {
        const t = Math.min(1, Math.max(0, position));
        let index = 0;
        while (index < stops.length - 2 && t > stops[index + 1]) {
          index += 1;
        }
        const span = stops[index + 1] - stops[index] || 1;
        const local = (t - stops[index]) / span;
        return colors[index].map(
          (channel, channelIndex) =>
            channel + (colors[index + 1][channelIndex] - channel) * local
        );
      };

      const patternAlpha = 0.09;
      const withPattern = (color: number[]) =>
        color.map(
          (channel) => channel * (1 - patternAlpha) + 255 * patternAlpha
        );

      const samples = [];
      for (const element of panel.querySelectorAll('p, li')) {
        const rect = element.getBoundingClientRect();
        const style = getComputedStyle(element);
        if (
          rect.width <= 0 ||
          rect.height <= 0 ||
          style.visibility === 'hidden'
        ) {
          continue;
        }
        const x = Math.max(0, rect.left - panelRect.left);
        const y = Math.max(0, rect.top - panelRect.top);
        const lightest = Math.min(x / panelRect.width, y / panelRect.height);
        samples.push({
          text: (element.textContent ?? '').trim(),
          contrast: contrastWithWhite(withPattern(colorAt(lightest))),
        });
      }

      const texture = document.querySelector(
        '[data-testid="auth-brand-texture"]'
      );
      return {
        backgroundImage,
        pattern: texture ? getComputedStyle(texture).backgroundImage : '',
        samples,
      };
    });

  expect(result.backgroundImage, label).toContain('linear-gradient');
  expect(result.backgroundImage, label).toContain('to right bottom');
  expect(result.backgroundImage, label).toContain('rgb(205, 63, 23)');
  expect(result.backgroundImage, label).toContain('rgb(143, 30, 22)');
  expect(result.pattern, label).toContain('rgba(255, 255, 255, 0.09)');
  expect(result.samples.length, label).toBeGreaterThan(0);

  const failing = result.samples.filter((sample) => sample.contrast < 4.5);
  expect(failing, `${label}: labels below 4.5:1`).toEqual([]);
  return Math.min(...result.samples.map((sample) => sample.contrast));
}

test.describe('admin auth design', () => {
  test('the branded login renders at phone and desktop widths', async ({
    page,
  }) => {
    for (const viewport of [
      { width: 390, height: 844 },
      { width: 1280, height: 900 },
    ]) {
      await page.setViewportSize(viewport);
      await page.goto(`${ADMIN_URL}/en/login`);

      await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
      await expect(
        page.getByRole('heading', { name: EN.heading, level: 1 })
      ).toBeVisible();

      // Exactly one logo, and it belongs to the brand panel. On desktop the
      // form column no longer repeats it.
      const logo = page.getByRole('img', { name: EN.brand, exact: true });
      await expect(logo).toHaveCount(1);
      await expect(
        page
          .getByTestId('auth-brand-panel')
          .getByRole('img', { name: EN.brand, exact: true })
      ).toBeVisible();

      const panel = page.getByTestId('auth-brand-panel');
      await expect(
        panel.getByText(EN.brandTitle, { exact: true })
      ).toBeVisible();

      if (viewport.width >= 768) {
        for (const capability of EN.capabilities) {
          await expect(
            panel.getByText(capability, { exact: true })
          ).toBeVisible();
        }
        expect(
          await panel.locator('ul svg[aria-hidden="true"]').count()
        ).toBeGreaterThanOrEqual(4);
      } else {
        // The phone strip keeps only the logo and the heading.
        for (const capability of EN.capabilities) {
          await expect(
            panel.getByText(capability, { exact: true })
          ).toBeHidden();
        }
      }

      await expect(page.getByLabel(EN.email, { exact: true })).toBeVisible();
      await expect(page.getByLabel(EN.password, { exact: true })).toBeVisible();
      await expect(
        page.getByRole('button', { name: EN.submit, exact: true })
      ).toBeVisible();

      // No language switcher on any auth screen, and no reset link on login.
      await expect(page.getByRole('button', { name: /Language:/ })).toHaveCount(
        0
      );
      await expect(
        page.getByRole('link', { name: 'Reset it', exact: true })
      ).toHaveCount(0);
      await expect(
        page.getByText('Forgot your password?', { exact: true })
      ).toHaveCount(0);

      await expectNoHorizontalOverflow(page, `login at ${viewport.width}px`);
    }
  });

  test('the login card is centered and content-sized at 1280x800', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`${ADMIN_URL}/en/login`);

    const card = page.getByTestId('auth-card');
    await expect(card).toBeVisible();

    const box = await card.boundingBox();
    expect(box, 'card bounding box').not.toBeNull();
    if (!box) return;

    // The page is exactly 800px high: the card must sit on the viewport
    // center line, not above it, and must not stretch to a fixed tall size.
    expect(
      Math.abs(box.y + box.height / 2 - 400),
      'vertical center at 1280x800'
    ).toBeLessThanOrEqual(8);
    expect(box.height, 'card height at 1280x800').toBeLessThan(700);
    expect(
      Math.abs(box.x + box.width / 2 - 640),
      'horizontal center at 1280x800'
    ).toBeLessThanOrEqual(8);

    // Phone layout stays compact and never overflows sideways.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${ADMIN_URL}/en/login`);
    await expectNoHorizontalOverflow(page, 'login at 390px');
  });

  test('the password visibility toggle keeps the value and aria-pressed', async ({
    page,
  }) => {
    await page.goto(`${ADMIN_URL}/en/login`);
    await waitForHydration(page);

    const password = page.getByLabel(EN.password, { exact: true });
    const show = page.getByRole('button', {
      name: EN.showPassword,
      exact: true,
    });

    await password.fill('Visible-secret-123');
    await expect(password).toHaveAttribute('type', 'password');
    await expect(show).toHaveAttribute('aria-pressed', 'false');

    await show.click();
    await expect(password).toHaveAttribute('type', 'text');
    await expect(password).toHaveValue('Visible-secret-123');

    const hide = page.getByRole('button', {
      name: EN.hidePassword,
      exact: true,
    });
    await expect(hide).toHaveAttribute('aria-pressed', 'true');

    await hide.click();
    await expect(password).toHaveAttribute('type', 'password');
    await expect(password).toHaveValue('Visible-secret-123');
    await expect(show).toHaveAttribute('aria-pressed', 'false');
  });

  test('Arabic auth URLs redirect to /en and keep the query string', async ({
    page,
  }) => {
    const redirects = [
      {
        from: '/ar/login?callbackUrl=%2Far%2Fmachines',
        to: '/en/login?callbackUrl=%2Far%2Fmachines',
        heading: EN.heading,
      },
      {
        from: '/ar/forgot-password?source=design-e2e',
        to: '/en/forgot-password?source=design-e2e',
        heading: EN.forgotHeading,
      },
      {
        from: '/ar/reset-password?token=ar-design-token',
        to: '/en/reset-password?token=ar-design-token',
        heading: EN.resetHeading,
      },
    ] as const;

    for (const target of redirects) {
      await page.goto(`${ADMIN_URL}${target.from}`);
      await expect(page).toHaveURL(`${ADMIN_URL}${target.to}`);
      await expect(
        page.getByRole('heading', { name: target.heading, level: 1 })
      ).toBeVisible();
      await expect(page.locator('html')).toHaveAttribute('lang', 'en');

      // Same-origin only: the redirect target is built from the known route,
      // never from the request.
      expect(new URL(page.url()).origin).toBe(new URL(ADMIN_URL).origin);
    }

    // The English route is a fixed point, so the redirect cannot loop.
    await page.goto(`${ADMIN_URL}/en/login`);
    await expect(page).toHaveURL(`${ADMIN_URL}/en/login`);
  });

  test('the root layout stays English across auth redirects in both directions', async ({
    page,
  }) => {
    const consoleProblems: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error' || message.type() === 'warning') {
        consoleProblems.push(message.text());
      }
    });
    page.on('pageerror', (error) => consoleProblems.push(error.message));

    async function expectEnglishDocument(label: string) {
      await expect(page.locator('html'), label).toHaveAttribute('lang', 'en');
      await expect(page.locator('html'), label).toHaveAttribute('dir', 'ltr');
    }

    // The owner's sequence: an Arabic auth URL first, then English. The
    // document must be English (not the old Arabic shell) and the redirect
    // must also sync the locale cookie to the URL.
    await page.goto(`${ADMIN_URL}/ar/login`);
    await expect(page).toHaveURL(`${ADMIN_URL}/en/login`);
    await waitForHydration(page);
    await expectEnglishDocument('/ar/login -> /en/login');
    const localeCookie = (await page.context().cookies()).find(
      (cookie) => cookie.name === 'NEXT_LOCALE'
    );
    expect(localeCookie?.value, 'NEXT_LOCALE after the redirect').toBe('en');

    for (const target of AUTH_PAGES) {
      await page.goto(`${ADMIN_URL}/en${target.path}`);
      await waitForHydration(page);
      await expectEnglishDocument(target.name);
    }

    // The reverse order: English first, then an Arabic auth URL.
    await page.goto(`${ADMIN_URL}/en/login`);
    await expectEnglishDocument('/en/login');
    await page.goto(`${ADMIN_URL}/ar/forgot-password`);
    await expect(page).toHaveURL(`${ADMIN_URL}/en/forgot-password`);
    await waitForHydration(page);
    await expectEnglishDocument('/en/login -> /ar/forgot-password');

    const hydrationProblems = consoleProblems.filter((text) =>
      /hydrat|did not match/i.test(text)
    );
    expect(hydrationProblems, 'hydration console errors').toEqual([]);
  });

  test('browser page translation is disabled on auth and signed-in pages', async ({
    browser,
  }) => {
    test.skip(!ADMIN_PASSWORD, 'ADMIN_PASSWORD env is required');

    async function expectTranslationDisabled(page: Page, label: string) {
      await waitForHydration(page);
      const documentState = await page.evaluate(() => ({
        translate: document.documentElement.getAttribute('translate'),
        google: document
          .querySelector('meta[name="google"]')
          ?.getAttribute('content'),
        robots: document
          .querySelector('meta[name="robots"]')
          ?.getAttribute('content'),
      }));

      expect(documentState.translate, `${label}: html[translate]`).toBe('no');
      expect(documentState.google, `${label}: meta google`).toBe('notranslate');
      // The anti-translation metadata must not have replaced the existing
      // noindex/nofollow robots metadata.
      expect(documentState.robots, `${label}: meta robots`).toContain(
        'noindex'
      );
    }

    const anonymousContext = await browser.newContext();
    const loginPage = await anonymousContext.newPage();
    await loginPage.goto(`${ADMIN_URL}/en/login`);
    await expectTranslationDisabled(loginPage, '/en/login');
    await anonymousContext.close();

    const state = await loginState(
      browser,
      copyFor('en'),
      ADMIN_EMAIL,
      ADMIN_PASSWORD
    );
    const adminContext = await browser.newContext({ storageState: state });
    const adminPage = await adminContext.newPage();
    await adminPage.goto(`${ADMIN_URL}/en/machines`);
    await expect(adminPage).toHaveURL(`${ADMIN_URL}/en/machines`);
    await expect(adminPage.getByRole('main')).toBeVisible();
    await expectTranslationDisabled(adminPage, '/en/machines (signed in)');
    await adminContext.close();
  });

  test('an early pre-hydration <html> mutation leaves the login usable', async ({
    browser,
  }) => {
    // Chrome's built-in translator rewrites <html lang> and adds classes
    // before React hydrates, which Playwright cannot trigger directly. An
    // init script runs before any page script; a MutationObserver mutates
    // <html> the moment the parser creates it, while readyState is still
    // "loading" (before the deferred Next.js bundles can hydrate).
    const context = await browser.newContext();
    await context.addInitScript(() => {
      const mutate = () => {
        const html = document.documentElement;
        if (!html) {
          return false;
        }
        html.lang = 'ar';
        html.classList.add('translated-ltr');
        html.dataset.simulationReadyState = document.readyState;
        return true;
      };

      if (!mutate()) {
        const observer = new MutationObserver(() => {
          if (mutate()) {
            observer.disconnect();
          }
        });
        observer.observe(document, { childList: true, subtree: true });
      }
    });

    const page = await context.newPage();
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    await page.goto(`${ADMIN_URL}/en/login`);

    // Proves the mutation landed before hydration, not after it.
    await expect(page.locator('html')).toHaveAttribute(
      'data-simulation-ready-state',
      'loading'
    );
    await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
    // The translator is told to stay out, even though this script bypasses it.
    await expect(page.locator('html')).toHaveAttribute('translate', 'no');

    // The deliberate mutation makes React report its attribute mismatch — the
    // same warning the owner sees. The page must still hydrate and work.
    await waitForHydration(page);
    await expect(
      page.getByRole('heading', { name: EN.heading, level: 1 })
    ).toBeVisible();
    const email = page.getByLabel(EN.email, { exact: true });
    await email.fill('translation-sim@example.com');
    await expect(email).toHaveValue('translation-sim@example.com');
    await expect(
      page.getByRole('button', { name: EN.submit, exact: true })
    ).toBeEnabled();
    expect(pageErrors, 'page errors').toEqual([]);

    await context.close();
  });

  test('validation copy is English after an Arabic auth URL redirect', async ({
    page,
  }) => {
    await page.goto(`${ADMIN_URL}/ar/login`);
    await expect(page).toHaveURL(`${ADMIN_URL}/en/login`);
    await waitForHydration(page);

    await page.getByRole('button', { name: EN.submit, exact: true }).click();

    await expect(
      page.getByText('Enter a valid email address.', { exact: true })
    ).toBeVisible();
    await expect(
      page.getByText('Enter your password.', { exact: true })
    ).toBeVisible();
  });

  test('forgot and reset still work when opened directly', async ({ page }) => {
    await page.goto(`${ADMIN_URL}/en/forgot-password`);
    await expect(
      page.getByRole('heading', { name: EN.forgotHeading, level: 1 })
    ).toBeVisible();
    await expect(page.getByLabel(EN.email, { exact: true })).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Send reset link', exact: true })
    ).toBeVisible();

    await page.goto(`${ADMIN_URL}/en/reset-password?token=design-e2e-token`);
    await expect(
      page.getByRole('heading', { name: EN.resetHeading, level: 1 })
    ).toBeVisible();
    await expect(
      page.getByLabel('New password', { exact: true })
    ).toBeVisible();
    await expect(
      page.getByLabel('Confirm new password', { exact: true })
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Set new password', exact: true })
    ).toBeVisible();

    await page.goto(`${ADMIN_URL}/en/reset-password`);
    await expect(
      page.getByRole('alert').filter({
        hasText: 'This reset link is invalid or expired.',
      })
    ).toBeVisible();
  });

  test('the login page has no language switcher or forgot-password link', async ({
    page,
  }) => {
    await page.goto(`${ADMIN_URL}/en/login`);
    await expect(page.getByRole('button', { name: /Language:/ })).toHaveCount(
      0
    );
    await expect(page.getByText('Language:', { exact: true })).toHaveCount(0);
    await expect(
      page.getByRole('link', { name: 'Reset it', exact: true })
    ).toHaveCount(0);
    await expect(page.locator('a[href*="forgot-password"]')).toHaveCount(0);
  });

  test('every auth page fits a 390px and a 1280px viewport', async ({
    page,
  }) => {
    for (const viewport of [
      { width: 390, height: 844 },
      { width: 1280, height: 900 },
    ]) {
      await page.setViewportSize(viewport);
      for (const target of AUTH_PAGES) {
        await page.goto(`${ADMIN_URL}/en${target.path}`);
        await expect(page.getByRole('main')).toBeVisible();
        await expect(
          page.getByRole('heading', {
            name: target.heading,
            level: 1,
          })
        ).toBeVisible();
        await expect(
          page.getByRole('button', { name: /Language:/ })
        ).toHaveCount(0);
        await expectNoHorizontalOverflow(
          page,
          `${target.name} at ${viewport.width}px`
        );
      }
    }
  });

  test('labels on the textured gradient stay above 4.5:1 at both widths', async ({
    page,
  }) => {
    for (const viewport of [
      { width: 390, height: 844 },
      { width: 1280, height: 900 },
    ]) {
      await page.setViewportSize(viewport);
      await page.goto(`${ADMIN_URL}/en/login`);
      const minimum = await minTextContrast(
        page,
        `login at ${viewport.width}px`
      );
      expect(
        minimum,
        `minimum label contrast at ${viewport.width}px`
      ).toBeGreaterThanOrEqual(4.5);
    }
  });

  for (const target of AUTH_PAGES) {
    test(`${target.name} has no serious or critical axe violations`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.goto(`${ADMIN_URL}/en${target.path}`);
      await expect(page.getByRole('main')).toBeVisible();
      await waitForHydration(page);
      await page.waitForLoadState('networkidle');

      await expectNoSeriousAxeViolations(page, target.name);
    });
  }
});
