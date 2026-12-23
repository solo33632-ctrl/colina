import type { Metadata } from 'next';
import { hasLocale } from 'next-intl';
import { getTranslations } from 'next-intl/server';
import { NotFoundContent } from '@/components/not-found-content';
import { routing } from '@/i18n/routing';

type Props = {
  params: Promise<{ locale: string }>;
};

// 404s are never indexable, and they must not inherit the layout's canonical
// (which points at the home page) — `canonical: null` drops it. Next's
// metadata resolver passes the route params accumulated up to this segment,
// so metadata can be localized from the URL without calling next-intl's
// `getLocale()`/`getTranslations()` without an explicit locale (which would
// fall back to request headers in production error recovery).
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale: requestedLocale } = await params;
  const locale = hasLocale(routing.locales, requestedLocale)
    ? requestedLocale
    : routing.defaultLocale;
  const t = await getTranslations({ locale, namespace: 'NotFound' });
  return {
    title: t('title'),
    description: t('description'),
    robots: { index: false, follow: false },
    alternates: { canonical: null },
  };
}

// Every page-level `notFound()` in the locale tree lands here. The localized
// UI reads the locale/messages from the layout's client intl provider, so this
// boundary stays free of server headers during static/ISR renders.
export default function NotFound() {
  return <NotFoundContent />;
}
