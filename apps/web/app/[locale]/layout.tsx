import type { Metadata } from 'next';
import { IBM_Plex_Sans, IBM_Plex_Sans_Arabic } from 'next/font/google';
import type { ReactNode } from 'react';
import { hasLocale, NextIntlClientProvider } from 'next-intl';
import {
  getMessages,
  getTranslations,
  setRequestLocale,
} from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ImageProtection } from '@/components/image-protection';
import { SiteFooter } from '@/components/site-footer';
import { SiteHeader } from '@/components/site-header';
import { WhatsappButton } from '@/components/whatsapp-button';
import { routing } from '@/i18n/routing';
import {
  buildPageMetadata,
  defaultShareImageUrl,
  getMetadataBase,
} from '@/lib/seo';
import { getSiteSettings } from '@/lib/site-settings';
import { buildWhatsappUrl } from '@/lib/whatsapp';
import '../globals.css';

// Arabic UI face: full Arabic coverage, 100–700 weights, engineered for
// UI legibility; pairs metrically with IBM Plex Sans (Latin) below.
//
// Both faces live in this shared layout, so `next/font` would preload every
// generated file for BOTH languages on every page: measured at nine files /
// ~238 KB, of which an English page uses one (IBM Plex Sans is a variable
// font) and an Arabic page uses the eight IBM Plex Sans Arabic files. The
// preload hints cannot vary by locale here, so they are off; the generated
// @font-face rules are unchanged and the browser fetches exactly the faces
// the current locale renders. `display: 'swap'` still applies.
const arabic = IBM_Plex_Sans_Arabic({
  subsets: ['arabic', 'latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-arabic',
  display: 'swap',
  preload: false,
});

const latin = IBM_Plex_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-latin',
  display: 'swap',
  preload: false,
});

type LocaleParams = {
  children: ReactNode;
  params: Promise<{ locale: string }>;
};

// The locale shell now reads the WhatsApp settings from the database, so every
// page under it is DB-driven. Hourly ISR is the same freshness window the rest
// of the public site uses (see agent.md) and keeps every page statically
// generated — nothing here becomes a per-request dynamic render.
export const revalidate = 3600;

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }
  const t = await getTranslations({ locale, namespace: 'Metadata' });
  const site = await getTranslations({ locale, namespace: 'Site' });
  return {
    metadataBase: getMetadataBase(),
    ...(await buildPageMetadata({
      locale,
      href: '/',
      title: t('title'),
      description: t('description'),
      siteName: site('name'),
      image: {
        url: defaultShareImageUrl(),
        alt: `${site('name')} — ${site('tagline')}`,
        width: 1200,
        height: 630,
      },
    })),
    // The public site is already bilingual. Chrome's page translator rewrites
    // <html lang> and adds classes before React hydrates, which shows up as a
    // hydration mismatch. `notranslate` tells it to leave the document alone.
    other: { google: 'notranslate' },
  };
}

export default async function LocaleLayout({ children, params }: LocaleParams) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }

  // Distribute the locale to next-intl so Server Components can render
  // statically instead of falling back to `headers()`.
  setRequestLocale(locale);

  const messages = await getMessages();
  // Direction is driven by the active locale — never hardcoded.
  const direction = locale === 'ar' ? 'rtl' : 'ltr';

  // One settings read for the whole request tree (the contact page asks for
  // the same cached value). The locale's stored greeting wins; a blank or
  // missing one falls back to the standard greeting in the messages file.
  const whatsapp = await getTranslations('Whatsapp');
  const header = await getTranslations('Header');
  const settings = await getSiteSettings();
  const storedMessage =
    locale === 'ar' ? settings.whatsappMessageAr : settings.whatsappMessageEn;
  const whatsappHref = settings.whatsappNumber
    ? buildWhatsappUrl(
        settings.whatsappNumber,
        storedMessage?.trim() || whatsapp('defaultMessage')
      )
    : null;

  return (
    <html
      lang={locale}
      dir={direction}
      translate="no"
      className={`${arabic.variable} ${latin.variable}`}
    >
      <body
        className={
          locale === 'ar'
            ? 'bg-stone-50 font-arabic text-stone-900'
            : 'bg-stone-50 font-sans text-stone-900'
        }
      >
        {/* First focusable element in the document: hidden until keyboard
            focus, then pinned above the header. It targets the `<main>`
            landmark every page renders. */}
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:start-4 focus:top-4 focus:z-[60] focus:rounded-md focus:bg-white focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-stone-900 focus:shadow-lg focus:outline-2 focus:outline-offset-2 focus:outline-brand-600"
        >
          {header('skipToContent')}
        </a>
        <NextIntlClientProvider messages={messages}>
          {/* Renders nothing; installs the shared photo copy deterrent once. */}
          <ImageProtection />
          <SiteHeader />
          {children}
          <SiteFooter hasWhatsapp={whatsappHref !== null} />
          {whatsappHref ? (
            <WhatsappButton
              href={whatsappHref}
              label={whatsapp('buttonLabel')}
            />
          ) : null}
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
