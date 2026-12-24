import type { Metadata } from 'next';
import { hasLocale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { Container } from '@colina/ui';
import { ContactForm } from '@/components/contact-form';
import { ContactInfo } from '@/components/contact-info';
import { PageViewTracker } from '@/components/page-view-tracker';
import { routing } from '@/i18n/routing';
import { buildPageMetadata } from '@/lib/seo';
import { getSiteSettings } from '@/lib/site-settings';
import { buildWhatsappUrl } from '@/lib/whatsapp';

// Static page reusing the shared ContactForm. The contact details and the
// WhatsApp row are DB-driven, so the page follows the site's hourly freshness
// window like every other DB-backed page.
export const revalidate = 3600;

type Props = {
  params: Promise<{ locale: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }
  const t = await getTranslations({ locale, namespace: 'ContactPage' });
  const site = await getTranslations({ locale, namespace: 'Site' });
  return buildPageMetadata({
    locale,
    href: '/contact',
    title: t('heading'),
    description: t('subheading'),
    siteName: site('name'),
  });
}

export default async function ContactPage({ params }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }

  // Enable static rendering (see `i18n/request.ts` for why this call exists).
  setRequestLocale(locale);

  const [t, whatsapp] = await Promise.all([
    getTranslations('ContactPage'),
    getTranslations('Whatsapp'),
  ]);

  // Same cached read as the layout, and the same locale fallback: a blank
  // stored greeting becomes the standard one, and an invalid/missing number
  // renders no WhatsApp row and no floating button.
  const settings = await getSiteSettings();
  const storedMessage =
    locale === 'ar' ? settings.whatsappMessageAr : settings.whatsappMessageEn;
  const whatsappHref = settings.whatsappNumber
    ? buildWhatsappUrl(
        settings.whatsappNumber,
        storedMessage?.trim() || whatsapp('defaultMessage')
      )
    : null;

  // The current locale wins; the other language is a fallback only when the
  // current one is blank, so the info block never shows both.
  const address =
    locale === 'ar'
      ? (settings.factoryAddressAr ?? settings.factoryAddressEn)
      : (settings.factoryAddressEn ?? settings.factoryAddressAr);
  const hours =
    locale === 'ar'
      ? (settings.workingHoursAr ?? settings.workingHoursEn)
      : (settings.workingHoursEn ?? settings.workingHoursAr);

  const hasContactInfo = Boolean(
    address ||
      hours ||
      settings.contactPhone ||
      settings.contactEmail ||
      whatsappHref
  );

  return (
    <main id="main-content" tabIndex={-1} className="outline-none">
      <PageViewTracker path="/contact" locale={locale} />
      <Container className="py-16">
        <h1 className="text-center text-2xl font-bold text-stone-900 sm:text-3xl">
          {t('heading')}
        </h1>
        <p className="mx-auto mt-2 max-w-2xl text-center text-stone-600">
          {t('subheading')}
        </p>
        <div
          className={
            hasContactInfo ? 'mt-10 grid gap-8 lg:grid-cols-5' : 'mt-10'
          }
        >
          {hasContactInfo ? (
            <div className="min-w-0 lg:col-span-2">
              <ContactInfo
                address={address}
                hours={hours}
                phone={settings.contactPhone}
                email={settings.contactEmail}
                mapsUrl={settings.mapsUrl}
                whatsappNumber={settings.whatsappNumber}
                whatsappHref={whatsappHref}
              />
            </div>
          ) : null}
          <div
            className={
              hasContactInfo
                ? 'min-w-0 lg:col-span-3'
                : 'mx-auto w-full max-w-xl'
            }
          >
            <ContactForm />
          </div>
        </div>
      </Container>
    </main>
  );
}
