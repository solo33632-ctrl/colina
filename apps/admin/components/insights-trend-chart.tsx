import { getLocale, getTranslations } from 'next-intl/server';
import type { TrafficReport } from '@/lib/insights-traffic';
import { formatFullDate, formatNumber, formatShortDate } from '@/lib/format';
import { Icon } from '@/components/icons';
import { InsightsLineChart } from '@/components/insights-line-chart';

// The server wrapper localizes the chart labels and hands the numbers to the
// small client component that owns hover/focus. No geometry is duplicated:
// both sides use the same pure helpers in lib/insights-chart.
export async function InsightsTrendChart({
  report,
}: {
  report: TrafficReport;
}) {
  const t = await getTranslations('Insights');
  const locale = await getLocale();
  const adminLocale = locale as 'ar' | 'en';

  if (report.total === 0 || report.series.length === 0) {
    return (
      <div
        data-testid="insights-traffic-empty"
        className="flex flex-col items-center justify-center gap-4 rounded-2xl bg-stone-50 px-6 py-12 text-center"
      >
        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-stone-400 shadow-sm">
          <Icon name="chart" className="h-5 w-5" />
        </span>
        <div>
          <p className="text-sm font-semibold text-stone-900">
            {t('trendEmptyTitle')}
          </p>
          <p className="mt-1 max-w-sm text-sm text-stone-500">
            {t('trendEmptyDetail')}
          </p>
        </div>
      </div>
    );
  }

  const points = report.series.map((day, index) => ({
    key: day.date.toISOString(),
    shortDate: formatShortDate(day.date, adminLocale),
    fullDate: formatFullDate(day.date, adminLocale),
    current: day.count,
    previous: report.previousSeries[index]?.count ?? 0,
  }));

  return (
    <InsightsLineChart
      points={points}
      direction={adminLocale === 'ar' ? 'rtl' : 'ltr'}
      strings={{
        ariaLabel: t('trendSummary', {
          days: formatNumber(report.days, adminLocale),
          total: formatNumber(report.total, adminLocale),
        }),
        legendCurrent: t('trendLegendCurrent'),
        legendPrevious: t('trendLegendPrevious'),
        previousNote: t('trendPreviousNote'),
        keyboardHint: t('trendKeyboardHint'),
        tableCaption: t('trendTableCaption'),
        tableDate: t('tableDate'),
        tableCurrent: t('tableViews'),
        tablePrevious: t('tablePrevious'),
      }}
    />
  );
}
