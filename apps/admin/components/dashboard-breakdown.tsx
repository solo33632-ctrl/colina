import { getLocale, getTranslations } from 'next-intl/server';
import type { DashboardRequests } from '@/lib/dashboard-data';
import { statusBreakdown } from '@/lib/dashboard-stats';
import { formatNumber, formatPercent } from '@/lib/format';
import { Icon } from './icons';
import { BreakdownProgressRows } from './insights-breakdown';
import { Card } from './ui/card';

// Brand tints, strongest first. Equal totals deliberately share a tint: the
// ranking is about the size of the queue, not about inventing an order between
// two statuses that hold the same number of requests.
const BRAND_BARS = ['bg-brand-700', 'bg-brand-500', 'bg-brand-300'] as const;

export async function DashboardBreakdownCard({
  requests,
  days,
}: {
  requests: DashboardRequests;
  days: number;
}) {
  const t = await getTranslations('Dashboard');
  const leads = await getTranslations('Leads');
  const locale = (await getLocale()) as 'ar' | 'en';
  const daysLabel = formatNumber(days, locale);
  const breakdown = statusBreakdown(requests.counts);

  const positiveTotals = [
    ...new Set(
      breakdown.rows.filter((row) => row.total > 0).map((row) => row.total)
    ),
  ].sort((a, b) => b - a);
  const tintForTotal = new Map(
    positiveTotals.map((total, index) => [
      total,
      BRAND_BARS[Math.min(index, BRAND_BARS.length - 1)],
    ])
  );

  const rows = breakdown.rows.map((row) => ({
    key: row.status,
    label: leads(`statuses.${row.status}`),
    total: row.total,
    share: row.share,
    color: tintForTotal.get(row.total) ?? 'bg-brand-300',
    totalLabel: formatNumber(row.total, locale),
    shareLabel: formatPercent(row.share, locale),
  }));

  return (
    <Card
      className="h-full min-w-0"
      title={t('breakdownHeading')}
      description={t('breakdownDescription', { days: daysLabel })}
    >
      {breakdown.total === 0 ? (
        <div
          data-testid="dashboard-breakdown-empty"
          className="mt-6 flex flex-col items-center justify-center gap-3 rounded-2xl bg-stone-50 px-6 py-12 text-center"
        >
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-stone-400 shadow-sm">
            <Icon name="leads" className="h-5 w-5" />
          </span>
          <p className="max-w-xs text-sm text-stone-500">
            {t('breakdownEmpty', { days: daysLabel })}
          </p>
        </div>
      ) : (
        <>
          <div className="mt-6">
            <BreakdownProgressRows rows={rows} testId="dashboard-breakdown" />
          </div>

          <dl className="mt-6 grid grid-cols-2 gap-3 border-t border-stone-100 pt-4">
            <div>
              <dt className="text-xs font-medium uppercase tracking-[0.12em] text-stone-500 rtl:tracking-normal">
                {t('breakdownTotal')}
              </dt>
              <dd
                data-testid="dashboard-breakdown-total"
                className="mt-1 text-xl font-semibold tabular-nums text-stone-900"
              >
                {formatNumber(breakdown.total, locale)}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-[0.12em] text-stone-500 rtl:tracking-normal">
                {t('breakdownResolved')}
              </dt>
              <dd
                data-testid="dashboard-breakdown-resolved"
                className="mt-1 text-xl font-semibold tabular-nums text-stone-900"
              >
                {formatNumber(requests.counts.RESOLVED, locale)}
              </dd>
            </div>
          </dl>
        </>
      )}
    </Card>
  );
}
