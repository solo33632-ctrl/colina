import { getLocale, getTranslations } from 'next-intl/server';
import type { DashboardTraffic } from '@/lib/dashboard-data';
import { formatFullDate, formatNumber, formatShortDate } from '@/lib/format';
import { Icon } from './icons';
import { Card } from './ui/card';
import { DashboardDelta } from './dashboard-delta';
import { InsightsLineChart } from './insights-line-chart';

// The dashboard's 30-day page-view trend, built on the same chart the Insights
// page uses. The only differences are presentation flags (smooth strokes,
// dashed grid) and dashboard copy; the numbers and the hidden table stay the
// shared implementation.
export async function DashboardTrendCard({
  traffic,
}: {
  traffic: DashboardTraffic;
}) {
  const t = await getTranslations('Dashboard');
  const locale = (await getLocale()) as 'ar' | 'en';
  const daysLabel = formatNumber(traffic.days, locale);

  const points = traffic.series.map((day, index) => ({
    key: day.date.toISOString(),
    shortDate: formatShortDate(day.date, locale),
    fullDate: formatFullDate(day.date, locale),
    current: day.count,
    previous: traffic.previousSeries[index]?.count ?? 0,
  }));

  return (
    <Card
      className="h-full min-w-0"
      title={t('trendHeading')}
      action={
        <span className="inline-flex rounded-full border border-stone-200 bg-stone-50 px-3 py-1 text-xs font-medium text-stone-600">
          {t('periodLast30')}
        </span>
      }
    >
      <div className="mt-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.12em] text-stone-500 rtl:tracking-normal">
            {t('trendTotal')}
          </p>
          <p
            data-testid="dashboard-traffic-total"
            className="mt-1 text-3xl font-semibold tracking-tight tabular-nums text-stone-900"
          >
            {formatNumber(traffic.total, locale)}
          </p>
        </div>
        <DashboardDelta
          current={traffic.total}
          previous={traffic.previousTotal}
          days={traffic.days}
          testId="dashboard-traffic-delta"
        />
      </div>

      <div className="mt-4">
        {traffic.total === 0 || points.length === 0 ? (
          <div
            data-testid="dashboard-traffic-empty"
            className="flex flex-col items-center justify-center gap-3 rounded-2xl bg-stone-50 px-6 py-12 text-center"
          >
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-stone-400 shadow-sm">
              <Icon name="chart" className="h-5 w-5" />
            </span>
            <div>
              <p className="text-sm font-semibold text-stone-900">
                {t('trendEmptyTitle')}
              </p>
              <p className="mt-1 max-w-sm text-sm text-stone-500">
                {t('trendEmptyDetail', { days: daysLabel })}
              </p>
            </div>
          </div>
        ) : (
          <InsightsLineChart
            points={points}
            direction={locale === 'ar' ? 'rtl' : 'ltr'}
            smooth
            dashedGrid
            testId="dashboard-traffic-chart"
            strings={{
              ariaLabel: t('trendSummary', {
                days: daysLabel,
                total: formatNumber(traffic.total, locale),
              }),
              legendCurrent: t('trendLegendCurrent'),
              legendPrevious: t('trendLegendPrevious'),
              previousNote: t('trendPreviousNote'),
              keyboardHint: t('trendKeyboardHint'),
              tableCaption: t('trendTableCaption', { days: daysLabel }),
              tableDate: t('trendTableDate'),
              tableCurrent: t('trendTableCurrent'),
              tablePrevious: t('trendTablePrevious'),
            }}
          />
        )}
      </div>
    </Card>
  );
}
