import { getLocale, getTranslations } from 'next-intl/server';
import type { SecurityReport } from '@/lib/insights-security';
import { formatFullDate, formatNumber, formatShortDate } from '@/lib/format';
import { Icon } from '@/components/icons';
import { InsightsSecurityBarChart } from '@/components/insights-security-bar-chart';

// Server wrapper: localizes the dates and labels, then hands plain data to the
// small client component that owns hover/focus. Both insights charts share the
// pure scale/bar/label helpers in lib/insights-chart.
export async function InsightsSecurityChart({
  report,
}: {
  report: SecurityReport;
}) {
  const t = await getTranslations('Insights');
  const locale = (await getLocale()) as 'ar' | 'en';

  if (report.total === 0 || report.series.length === 0) {
    return (
      <div
        data-testid="insights-security-empty"
        className="flex flex-col items-center justify-center gap-4 rounded-2xl bg-stone-50 px-6 py-12 text-center"
      >
        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-green-700 shadow-sm">
          <Icon name="check" className="h-5 w-5" />
        </span>
        <div>
          <p className="text-sm font-semibold text-stone-900">
            {t('securityAllClearTitle')}
          </p>
          <p className="mt-1 max-w-sm text-sm text-stone-500">
            {t('securityAllClearDetail')}
          </p>
        </div>
      </div>
    );
  }

  const points = report.series.map((day) => ({
    key: day.date.toISOString(),
    shortDate: formatShortDate(day.date, locale),
    fullDate: formatFullDate(day.date, locale),
    total: day.total,
    counts: day.counts,
  }));

  const segments = report.types.map((row) => ({
    type: row.type,
    label: t(`eventTypes.${row.type}`),
    totalLabel: formatNumber(row.total, locale),
  }));

  return (
    <InsightsSecurityBarChart
      points={points}
      segments={segments}
      locale={locale}
      direction={locale === 'ar' ? 'rtl' : 'ltr'}
      strings={{
        ariaLabel: t('securityTrendSummary', {
          days: formatNumber(report.days, locale),
          total: formatNumber(report.total, locale),
        }),
        keyboardHint: t('trendKeyboardHint'),
        tableCaption: t('securityTrendTableCaption'),
        tableDate: t('tableDate'),
        tableTotal: t('totalEvents'),
      }}
    />
  );
}
