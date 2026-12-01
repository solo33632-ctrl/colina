import AxeBuilder from '@axe-core/playwright';
import { test, expect, type Page } from '@playwright/test';
import { createPartners, deletePartnersByTag } from './db-fixture';

const WEB_URL = process.env.WEB_URL ?? 'http://localhost:3000';
const SECTION = 'section[aria-labelledby="partners-heading"]';
const TRACK = '.colina-partners-track';

// The three lead forms the stage covers. The quote panel lives on a seeded
// machine page; the other two are static routes.
type Locale = 'en' | 'ar';

type FieldCase = {
  id: string;
  required: boolean;
  error?: Record<Locale, string>;
};

type FormCase = {
  name: string;
  path: string;
  form: string;
  submit: Record<Locale, string>;
  placeholder?: Record<Locale, string>;
  fields: FieldCase[];
};

const LOCALES: Locale[] = ['en', 'ar'];

const FORMS: FormCase[] = [
  {
    name: 'contact',
    path: '/contact',
    form: 'form:has(#contact-name)',
    submit: { en: 'Send message', ar: 'إرسال الرسالة' },
    fields: [
      {
        id: 'contact-name',
        required: true,
        error: {
          en: 'Please enter your name (at least 2 characters).',
          ar: 'يرجى إدخال الاسم (حرفان على الأقل).',
        },
      },
      {
        id: 'contact-email',
        required: true,
        error: {
          en: 'Please enter a valid email address.',
          ar: 'يرجى إدخال بريد إلكتروني صحيح.',
        },
      },
      {
        id: 'contact-phone',
        required: true,
        error: {
          en: 'Please enter a valid phone number.',
          ar: 'يرجى إدخال رقم هاتف صحيح.',
        },
      },
      {
        id: 'contact-message',
        required: true,
        error: {
          en: 'Please enter your message (at least 10 characters).',
          ar: 'يرجى إدخال رسالتك (10 أحرف على الأقل).',
        },
      },
    ],
  },
  {
    name: 'maintenance request',
    path: '/services',
    form: 'form:has(#maint-name)',
    submit: { en: 'Send request', ar: 'إرسال الطلب' },
    fields: [
      {
        id: 'maint-name',
        required: true,
        error: {
          en: 'Please enter your name (at least 2 characters).',
          ar: 'يرجى إدخال الاسم (حرفان على الأقل).',
        },
      },
      { id: 'maint-company', required: false },
      {
        id: 'maint-phone',
        required: true,
        error: {
          en: 'Please enter a valid phone number.',
          ar: 'يرجى إدخال رقم هاتف صحيح.',
        },
      },
      { id: 'maint-email', required: false },
      { id: 'maint-machine-model', required: false },
      {
        id: 'maint-message',
        required: true,
        error: {
          en: 'Please describe the issue (at least 10 characters).',
          ar: 'يرجى شرح المشكلة (10 أحرف على الأقل).',
        },
      },
    ],
  },
  {
    name: 'quote',
    path: '/machines/colina-belt-500',
    form: 'form:has(#quote-name)',
    submit: { en: 'Send quote request', ar: 'إرسال طلب عرض السعر' },
    placeholder: {
      en: 'Capacity, line speed, any other requirement…',
      ar: 'الطاقة الإنتاجية، سرعة الخط، أي متطلب آخر…',
    },
    fields: [
      {
        id: 'quote-name',
        required: true,
        error: {
          en: 'Please enter your name (at least 2 characters).',
          ar: 'يرجى إدخال اسمك (حرفان على الأقل).',
        },
      },
      {
        id: 'quote-phone',
        required: true,
        error: {
          en: 'Please enter a valid phone number.',
          ar: 'يرجى إدخال رقم هاتف صحيح.',
        },
      },
      { id: 'quote-email', required: false },
      { id: 'quote-company', required: false },
      {
        id: 'quote-message',
        required: true,
        error: {
          en: 'Please add a short message (at least 10 characters).',
          ar: 'يرجى إضافة رسالة قصيرة (10 أحرف على الأقل).',
        },
      },
    ],
  },
];

const PAUSE_LABEL: Record<Locale, string> = {
  en: 'Pause partner logos',
  ar: 'إيقاف شريط الشركاء',
};
const PLAY_LABEL: Record<Locale, string> = {
  en: 'Play partner logos',
  ar: 'تشغيل شريط الشركاء',
};

const TAG = 'st-a11y';
const STAMP = `${TAG}-forms-${Date.now().toString(36)}`;

/** The home splash only plays once per session; the marquee is what matters. */
async function skipIntro(page: Page) {
  await page.addInitScript(() => {
    try {
      sessionStorage.setItem('colina.intro-seen', '1');
    } catch {
      // A blocked-storage context is not what this test is about.
    }
  });
}

function rgbChannels(value: string) {
  const channels = value
    .match(/[\d.]+/g)
    ?.slice(0, 3)
    .map(Number);
  if (!channels || channels.length !== 3) {
    throw new Error(`Cannot read RGB channels from "${value}"`);
  }
  return channels;
}

function relativeLuminance([r, g, b]: number[]) {
  const linear = [r, g, b].map((channel) => {
    const value = channel / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

function contrastRatio(foreground: string, background: string) {
  const lighter = Math.max(
    relativeLuminance(rgbChannels(foreground)),
    relativeLuminance(rgbChannels(background))
  );
  const darker = Math.min(
    relativeLuminance(rgbChannels(foreground)),
    relativeLuminance(rgbChannels(background))
  );
  return (lighter + 0.05) / (darker + 0.05);
}

for (const formCase of FORMS) {
  for (const locale of LOCALES) {
    test.describe(`${formCase.name} form (${locale})`, () => {
      test('empty submit marks, links, announces and focuses the invalid fields', async ({
        page,
      }) => {
        await page.goto(`${WEB_URL}/${locale}${formCase.path}`);
        const form = page.locator(formCase.form);
        await expect(form).toBeVisible();

        await form
          .getByRole('button', { name: formCase.submit[locale] })
          .click();

        for (const field of formCase.fields) {
          const control = form.locator(`#${field.id}`);
          if (field.required) {
            await expect(control).toHaveJSProperty('required', true);
          } else {
            await expect(control).toHaveJSProperty('required', false);
          }
          if (!field.error) {
            await expect(control).not.toHaveAttribute('aria-invalid', 'true');
            continue;
          }

          await expect(control).toHaveAttribute('aria-invalid', 'true');
          await expect(control).toHaveAttribute(
            'aria-describedby',
            `${field.id}-error`
          );
          const message = form.locator(`#${field.id}-error`);
          await expect(message).toBeVisible();
          await expect(message).toHaveText(field.error[locale]);
          await expect(message).toHaveAttribute('role', 'alert');
        }

        // The first control in document order, not an arbitrary error key.
        await expect(form.locator(`#${formCase.fields[0].id}`)).toBeFocused();
      });

      test('form text meets color contrast, including the placeholder', async ({
        page,
      }) => {
        await page.goto(`${WEB_URL}/${locale}${formCase.path}`);
        const form = page.locator(formCase.form);
        await expect(form).toBeVisible();

        // Axe scoped to the form: the rest of these pages has its own a11y
        // coverage, and a page-level scan would make this test fail for
        // unrelated furniture rather than for the fields it is checking.
        const results = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
          .withRules(['color-contrast'])
          .include('form')
          .analyze();
        expect(
          results.violations.map((violation) => ({
            id: violation.id,
            targets: violation.nodes.map((node) => node.target),
          }))
        ).toEqual([]);

        if (!formCase.placeholder) {
          return;
        }

        const message = form.locator('#quote-message');
        await expect(message).toHaveAttribute(
          'placeholder',
          formCase.placeholder[locale]
        );
        const colors = await message.evaluate((element) => {
          const style = getComputedStyle(element);
          const background = style.backgroundColor;
          return {
            placeholder: getComputedStyle(element, '::placeholder').color,
            // The field is white; a transparent computed background would
            // otherwise contribute no luminance at all.
            background:
              background === 'rgba(0, 0, 0, 0)'
                ? 'rgb(255, 255, 255)'
                : background,
          };
        });
        expect(
          contrastRatio(colors.placeholder, colors.background),
          `placeholder contrast in ${locale}`
        ).toBeGreaterThanOrEqual(4.5);
      });
    });
  }
}

test.describe('partners marquee pause control', () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test.beforeAll(() => {
    // Leftovers from a crashed run are found by the same tag, and five rows
    // put the strip over the threshold where it actually moves. The seed has
    // four, so the extra fixtures are what makes this a marquee test.
    deletePartnersByTag(TAG);
    createPartners(
      Array.from({ length: 5 }, (_, index) => ({
        nameEn: `A11y Forms Partner ${index + 1} ${STAMP}`,
        nameAr: `شريك نماذج الوصول ${index + 1} ${STAMP}`,
        logo: `${WEB_URL}/logo.png`,
      }))
    );
  });

  test.afterAll(() => {
    deletePartnersByTag(TAG);
  });

  for (const locale of LOCALES) {
    test(`${locale}: starts running and toggles by mouse and keyboard`, async ({
      page,
    }) => {
      await skipIntro(page);
      await page.goto(`${WEB_URL}/${locale}`);
      const section = page.locator(SECTION);
      await section.scrollIntoViewIfNeeded();

      const control = section.locator('button[aria-pressed]');
      await expect(control).toHaveCount(1);
      await expect(control).toBeVisible();
      await expect(control).toHaveAttribute('aria-pressed', 'false');
      await expect(control).toHaveAccessibleName(PAUSE_LABEL[locale]);

      const track = page.locator(TRACK);
      const playState = () =>
        track.evaluate(
          (element) => getComputedStyle(element).animationPlayState
        );
      const position = () =>
        track.evaluate((element) => element.getBoundingClientRect().left);

      expect(await playState()).toBe('running');

      await control.click();
      await expect(control).toHaveAttribute('aria-pressed', 'true');
      await expect(control).toHaveAccessibleName(PLAY_LABEL[locale]);
      await expect.poll(playState).toBe('paused');

      // A paused strip actually holds still, rather than merely being labeled
      // paused while the keyframes continue.
      const pausedAt = await position();
      await page.waitForTimeout(1000);
      expect(Math.abs((await position()) - pausedAt)).toBeLessThan(1);

      // Reachable and operable from the keyboard: focus the control and use
      // Space rather than the mouse to resume the strip.
      await control.focus();
      await expect(control).toBeFocused();
      await page.keyboard.press('Space');
      await expect(control).toHaveAttribute('aria-pressed', 'false');
      await expect.poll(playState).toBe('running');
    });
  }
});
