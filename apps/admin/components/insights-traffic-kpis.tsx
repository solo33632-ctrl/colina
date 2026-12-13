import { getLocale, getTranslations } from 'next-intl/server';
import type { TrafficReport } from '@/lib/insights-traffic';
import { formatNumber, formatPercent, formatShortDate } from '@/lib/format';
import {
  TrafficAverageChange,
  TrafficChange,
} from '@/components/insights-change';
import { MetricCard } from '@/components/metric-card';

// The four numbers that answer "what happened in this window?".
//
// The change against the previous period is always spelled out in words and
// an arrow as well as colour: a red/green tint alone is not a signal every
// operator can read. The language card uses two rows with a small bar each,
// and keeps views and share in their own aligned columns.
export async function InsightsTrafficKpis({
  report,
}: {
  report: TrafficReport;
}) {
  const t = await getTranslations('Insights');
  const locale = await getLocale();
  const ar = report.locales.find((row) => row.locale === 'ar');
  const en = report.locales.find((row) => row.locale === 'en');
  const previousAverage =
    report.days > 0 ? report.previousTotal / report.days : 0;

  const languageRow = ({
    label,
    total,
    share,
    color,
  }: {
    label: string;
    total: number;
    share: number;
    color: string;
  }) => (
    <div key={label} className="grid gap-1.5">
      <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-baseline gap-3">
        <span className="truncate text-sm text-stone-700">{label}</span>
        <span className="text-end text-sm font-semibold tabular-nums text-stone-900">
          {formatNumber(total, locale)}
        </span>
        <span className="w-14 text-end text-xs tabular-nums text-stone-500">
          {formatPercent(share, locale)}
        </span>
      </div>
      <div
        className="h-1.5 overflow-hidden rounded-full bg-stone-100"
        aria-hidden="true"
      >
        <div
          className={`h-full rounded-full ${color}`}
          style={{ width: `${share}%` }}
        />
      </div>
    </div>
  );

  return (
    <div className="mt-5 grid items-stretch gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <MetricCard
        label={t('totalViews')}
        testId="insights-total-views"
        value={formatNumber(report.total, locale)}
        detail={
          <TrafficChange
            current={report.total}
            previous={report.previousTotal}
          />
        }
        caption={t('totalViewsDetail', { days: report.days })}
      />
      <MetricCard
        label={t('averagePerDay')}
        testId="insights-average-per-day"
        value={formatNumber(report.averagePerDay, locale, {
          maximumFractionDigits: 1,
        })}
        detail={
          <TrafficAverageChange
            current={report.averagePerDay}
            previous={previousAverage}
          />
        }
        caption={t('averageDetail', { days: report.days })}
      />
      <MetricCard
        label={t('busiestDay')}
        testId="insights-busiest-day"
        value={
          report.busiestDay
            ? formatShortDate(report.busiestDay.date, locale)
            : t('noVisits')
        }
        detail={
          report.busiestDay ? (
            <TrafficChange
              current={report.busiestDay.count}
              previous={report.previousBusiestDay?.count ?? 0}
            />
          ) : (
            <span className="inline-flex rounded-full border border-stone-200 bg-stone-100 px-2.5 py-1 text-xs font-medium text-stone-600">
              {t('changeSame')}
            </span>
          )
        }
        caption={
          report.busiestDay
            ? t('busiestDayViews', {
                count: formatNumber(report.busiestDay.count, locale),
              })
            : t('noVisitsDetail')
        }
      />
      <MetricCard
        label={t('localeSplitLabel')}
        testId="insights-locale-split"
        value={
          <div className="grid gap-3">
            {languageRow({
              label: t('localeArabic'),
              total: ar?.total ?? 0,
              share: ar?.share ?? 0,
              color: 'bg-chart-locale-ar',
            })}
            {languageRow({
              label: t('localeEnglish'),
              total: en?.total ?? 0,
              share: en?.share ?? 0,
              color: 'bg-chart-locale-en',
            })}
          </div>
        }
        caption={t('shareColumn')}
      />
    </div>
  );
}
