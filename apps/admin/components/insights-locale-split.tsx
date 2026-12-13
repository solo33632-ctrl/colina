import { getLocale, getTranslations } from 'next-intl/server';
import type { TrafficLocaleTotal } from '@/lib/insights-traffic';
import { formatNumber, formatPercent } from '@/lib/format';
import { InsightsBreakdown } from '@/components/insights-breakdown';

const LOCALE_COLORS: Record<string, string> = {
  ar: 'bg-chart-locale-ar',
  en: 'bg-chart-locale-en',
};

// Arabic vs English as one two-segment bar, with the exact counts and shares
// in the legend table. The bar is decorative; the table is the accessible
// content.
export async function InsightsLocaleSplit({
  locales,
}: {
  locales: TrafficLocaleTotal[];
}) {
  const t = await getTranslations('Insights');
  const locale = (await getLocale()) as 'ar' | 'en';
  const label = (code: string) =>
    code === 'ar' ? t('localeArabic') : t('localeEnglish');

  const rows = locales.map((row) => ({
    key: row.locale,
    label: label(row.locale),
    total: row.total,
    share: row.share,
    color: LOCALE_COLORS[row.locale] ?? 'bg-stone-400',
    totalLabel: formatNumber(row.total, locale),
    shareLabel: formatPercent(row.share, locale),
  }));

  return (
    <InsightsBreakdown
      rows={rows}
      labelHeader={t('languageColumn')}
      viewsHeader={t('breakdownViews')}
      shareHeader={t('shareColumn')}
      barTitle={(row) =>
        t('breakdownBarTitle', {
          label: row.label,
          views: row.totalLabel,
          share: row.shareLabel,
        })
      }
      testId="insights-locale-split-chart"
    />
  );
}
