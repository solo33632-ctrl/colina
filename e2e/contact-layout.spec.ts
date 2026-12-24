import AxeBuilder from '@axe-core/playwright';
import { test, expect, type Locator, type Page } from '@playwright/test';
import {
  DATABASE_URL,
  deleteSiteSettings,
  setSiteSettings,
} from './db-fixture';

const WEB_URL = process.env.WEB_URL ?? 'http://localhost:3000';

const TAG = 'st-7c';
const NUMBER = '201001234567';
const PHONE = '+20 100 123 4567';
const TEL = 'tel:+201001234567';
const EMAIL = 'sales@colina.example';
const MAPS_URL = 'https://maps.google.com/?q=30.0444,31.2357';

const ADDRESS_EN = '12 Industrial Road, Cairo';
const ADDRESS_AR = '١٢ شارع المصنع، القاهرة';
const HOURS_EN = 'Sun–Thu, 9:00–17:00';
const HOURS_AR = 'من الأحد إلى الخميس، 9 ص – 5 م';

const WHATSAPP_MESSAGE = {
  en: `${TAG} — Hello, I would like to ask about your production lines.`,
  ar: `${TAG} — مرحباً، أود الاستفسار عن خطوط الإنتاج.`,
} as const;

const copy = {
  en: {
    formHeading: 'Send us a message',
    formHelper: 'Share a few details and our team will get back to you.',
    address: ADDRESS_EN,
    hours: HOURS_EN,
    whatsappMessage: WHATSAPP_MESSAGE.en,
  },
  ar: {
    formHeading: 'أرسل لنا رسالة',
    formHelper: 'شاركنا بعض التفاصيل وسيعاود فريقنا التواصل معك.',
    address: ADDRESS_AR,
    hours: HOURS_AR,
    whatsappMessage: WHATSAPP_MESSAGE.ar,
  },
} as const;

type Locale = keyof typeof copy;

function whatsappUrl(message: string) {
  return `https://wa.me/${NUMBER}?text=${encodeURIComponent(message)}`;
}

function seedSettings() {
  setSiteSettings({
    whatsappNumber: NUMBER,
    whatsappMessageEn: WHATSAPP_MESSAGE.en,
    whatsappMessageAr: WHATSAPP_MESSAGE.ar,
    contactPhone: PHONE,
    contactEmail: EMAIL,
    factoryAddressEn: ADDRESS_EN,
    factoryAddressAr: ADDRESS_AR,
    workingHoursEn: HOURS_EN,
    workingHoursAr: HOURS_AR,
    mapsUrl: MAPS_URL,
  });
}

const infoCard = (page: Page) => page.getByTestId('contact-info');
const formCard = (page: Page) => page.getByTestId('contact-form-card');

async function box(locator: Locator) {
  const measured = await locator.boundingBox();
  if (!measured) {
    throw new Error('the element has no box');
  }
  return measured;
}

async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth
  );
  expect(overflow).toBeLessThanOrEqual(1);
}

async function expectNoAutoTranslate(page: Page) {
  await expect(page.locator('html')).toHaveAttribute('translate', 'no');
  await expect(page.locator('meta[name="google"]').first()).toHaveAttribute(
    'content',
    'notranslate'
  );
}

async function expectLtrIsolatedAndStartAligned(
  page: Page,
  rowTestId: string,
  locale: Locale
) {
  const span = page
    .getByTestId(rowTestId)
    .locator('span[dir="ltr"].colina-ltr-isolate');
  await expect(span).toHaveAttribute('dir', 'ltr');

  const measured = await span.evaluate(
    (element, direction) => {
      const style = getComputedStyle(element);
      const dd = element.closest('dd');
      if (!dd) {
        throw new Error('the LTR-isolated value is not inside a <dd>');
      }
      const spanRect = element.getBoundingClientRect();
      const ddRect = dd.getBoundingClientRect();
      const ddStyle = getComputedStyle(dd);
      const contentStart =
        ddRect.left +
        parseFloat(ddStyle.borderLeftWidth) +
        parseFloat(ddStyle.paddingLeft);
      const contentEnd =
        ddRect.right -
        parseFloat(ddStyle.borderRightWidth) -
        parseFloat(ddStyle.paddingRight);
      return {
        direction: style.direction,
        unicodeBidi: style.unicodeBidi,
        startOffset:
          direction === 'rtl'
            ? contentEnd - spanRect.right
            : spanRect.left - contentStart,
      };
    },
    locale === 'ar' ? 'rtl' : 'ltr'
  );

  expect(measured.direction).toBe('ltr');
  expect(measured.unicodeBidi).toBe('isolate');
  expect(Math.abs(measured.startOffset)).toBeLessThanOrEqual(2);
}

async function expectContent(page: Page, locale: Locale) {
  const text = copy[locale];
  const info = infoCard(page);
  const form = formCard(page);

  await expect(info).toBeVisible();
  await expect(form).toBeVisible();
  await expect(
    form.getByRole('heading', { level: 2, name: text.formHeading })
  ).toBeVisible();
  await expect(form.getByText(text.formHelper, { exact: true })).toBeVisible();
  await expect(page.getByTestId('contact-info-address')).toContainText(
    text.address
  );
  await expect(page.getByTestId('contact-info-hours')).toContainText(
    text.hours
  );

  const phoneLink = page.getByTestId('contact-info-phone').getByRole('link');
  await expect(phoneLink).toHaveAttribute('href', TEL);
  const emailLink = page.getByTestId('contact-info-email').getByRole('link');
  await expect(emailLink).toHaveAttribute('href', `mailto:${EMAIL}`);

  const whatsappLink = page
    .getByTestId('whatsapp-contact-row')
    .getByRole('link');
  await expect(whatsappLink).toHaveAttribute(
    'href',
    whatsappUrl(text.whatsappMessage)
  );
  await expect(whatsappLink).toHaveAttribute('target', '_blank');

  // Every row uses the same icon tile: identical size, brand tint, icon colour,
  // viewBox and stroke weight.
  const tiles = info.getByTestId('contact-info-icon');
  await expect(tiles).toHaveCount(5);
  const tileMetrics = await tiles.evaluateAll((elements) =>
    elements.map((element) => {
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      return {
        width: rect.width,
        height: rect.height,
        background: style.backgroundColor,
        color: style.color,
      };
    })
  );
  for (const tile of tileMetrics) {
    expect(tile.width).toBeCloseTo(40, 0);
    expect(tile.height).toBeCloseTo(40, 0);
    expect(tile.background).toBe(tileMetrics[0].background);
    expect(tile.color).toBe(tileMetrics[0].color);
  }
  const svgs = await tiles.locator('svg').evaluateAll((elements) =>
    elements.map((element) => ({
      viewBox: element.getAttribute('viewBox'),
      strokeWidth: element.getAttribute('stroke-width'),
    }))
  );
  expect(svgs).toHaveLength(5);
  expect(new Set(svgs.map((svg) => svg.viewBox)).size).toBe(1);
  expect(new Set(svgs.map((svg) => svg.strokeWidth)).size).toBe(1);
  expect(svgs[0].strokeWidth).toBe('1.8');

  await expectLtrIsolatedAndStartAligned(page, 'contact-info-phone', locale);
  await expectLtrIsolatedAndStartAligned(page, 'contact-info-email', locale);
}

async function expectFieldWidths(page: Page, allFullWidth: boolean) {
  const metrics = await page.evaluate(() => {
    const ids = [
      'contact-name',
      'contact-email',
      'contact-phone',
      'contact-message',
    ];
    const form = document.querySelector('main form');
    if (!form) {
      throw new Error('contact form not found');
    }
    const section = form.closest('section');
    if (!section) {
      throw new Error('contact form card not found');
    }
    const sectionStyle = getComputedStyle(section);
    const sectionInner =
      section.getBoundingClientRect().width -
      parseFloat(sectionStyle.paddingLeft) -
      parseFloat(sectionStyle.paddingRight);

    return {
      sectionInner,
      formWidth: form.getBoundingClientRect().width,
      fields: ids.map((id) => {
        const control = document.getElementById(id);
        if (!control || !control.parentElement) {
          throw new Error(`missing contact control #${id}`);
        }
        return {
          id,
          width: control.getBoundingClientRect().width,
          fieldWidth: control.parentElement.getBoundingClientRect().width,
        };
      }),
    };
  });

  // Every control fills its own field block, and the form fills the card's
  // inner width. Phone and message are always full-width; on phones (single
  // column) name and email are too. On desktop name/email share a row, so each
  // fills its half-row column rather than the whole card.
  expect(metrics.formWidth / metrics.sectionInner).toBeGreaterThanOrEqual(0.9);
  for (const field of metrics.fields) {
    expect(
      field.width / field.fieldWidth,
      `#${field.id} fills its field block`
    ).toBeGreaterThanOrEqual(0.9);
    if (
      allFullWidth ||
      field.id === 'contact-phone' ||
      field.id === 'contact-message'
    ) {
      expect(
        field.width / metrics.sectionInner,
        `#${field.id} spans the card inner width`
      ).toBeGreaterThanOrEqual(0.9);
    }
  }
  if (!allFullWidth) {
    for (const id of ['contact-name', 'contact-email']) {
      const field = metrics.fields.find((entry) => entry.id === id);
      expect(field).toBeDefined();
      expect(
        field!.width / metrics.sectionInner,
        `#${id} fills its half-row column`
      ).toBeGreaterThanOrEqual(0.45);
    }
  }
}

async function expectNoSeriousAxeViolations(page: Page, label: string) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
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

test.describe('contact page layout', () => {
  test.skip(!DATABASE_URL, 'DATABASE_URL is required to seed SiteSettings');

  test.beforeEach(() => {
    if (DATABASE_URL) {
      seedSettings();
    }
  });

  test.afterAll(() => {
    if (DATABASE_URL) {
      deleteSiteSettings();
    }
  });

  for (const locale of ['en', 'ar'] as const) {
    test.describe(`${locale} at 1280`, () => {
      test.use({ viewport: { width: 1280, height: 900 } });

      test('aligned cards, wide fields, links, icons, metadata and accessibility', async ({
        page,
      }) => {
        await page.goto(`${WEB_URL}/${locale}/contact`);

        await expectNoAutoTranslate(page);
        await expectNoHorizontalOverflow(page);
        await expectContent(page, locale);
        await expectFieldWidths(page, false);

        const infoBox = await box(infoCard(page));
        const formBox = await box(formCard(page));
        expect(Math.abs(infoBox.y - formBox.y)).toBeLessThanOrEqual(1);
        expect(Math.abs(infoBox.height - formBox.height)).toBeLessThanOrEqual(
          1
        );

        // Info card on the start side, form card on the end side, roughly
        // 2/5 and 3/5 of the row.
        if (locale === 'en') {
          expect(infoBox.x + infoBox.width).toBeLessThanOrEqual(formBox.x + 1);
        } else {
          expect(formBox.x + formBox.width).toBeLessThanOrEqual(infoBox.x + 1);
        }
        const total = infoBox.width + formBox.width;
        expect(infoBox.width / total).toBeGreaterThan(0.34);
        expect(infoBox.width / total).toBeLessThan(0.46);

        await expectNoSeriousAxeViolations(
          page,
          `${locale} contact page at 1280`
        );
      });
    });

    test.describe(`${locale} at 390`, () => {
      test.use({ viewport: { width: 390, height: 844 } });

      test('stacks cards, keeps full-width fields, links, icons and metadata', async ({
        page,
      }) => {
        await page.goto(`${WEB_URL}/${locale}/contact`);

        await expectNoAutoTranslate(page);
        await expectNoHorizontalOverflow(page);
        await expectContent(page, locale);
        await expectFieldWidths(page, true);

        const infoBox = await box(infoCard(page));
        const formBox = await box(formCard(page));
        expect(formBox.y).toBeGreaterThanOrEqual(
          infoBox.y + infoBox.height - 1
        );
        expect(Math.abs(infoBox.x - formBox.x)).toBeLessThanOrEqual(1);
        expect(Math.abs(infoBox.width - formBox.width)).toBeLessThanOrEqual(1);
      });
    });
  }
});
