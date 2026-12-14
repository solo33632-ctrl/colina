import { getLocale, getTranslations } from 'next-intl/server';
import { formatNumber, formatPercent } from '@/lib/format';
import { DASHBOARD_PERIOD_DAYS, dashboardDelta } from '@/lib/dashboard-stats';
import { Icon } from './icons';

// A small delta pill against the immediately previous equal period.
//
// The visible percentage is decorative for assistive technology; the full
// sentence ("Up 12.5% versus the previous 30 days") is rendered for screen
// readers, so direction is never conveyed by colour or arrow alone. When the
// previous period has no data there is no honest percentage, so the pill is
// omitted entirely rather than showing a fake -100%.
export async function DashboardDelta({
  current,
  previous,
  days = DASHBOARD_PERIOD_DAYS,
  testId,
}: {
  current: number;
  previous: number;
  days?: number;
  testId?: string;
}) {
  const delta = dashboardDelta(current, previous);
  if (delta.direction === 'none') {
    return null;
  }

  const t = await getTranslations('Dashboard');
  const locale = (await getLocale()) as 'ar' | 'en';
  const daysLabel = formatNumber(days, locale);

  if (delta.direction === 'same') {
    return (
      <span
        data-testid={testId}
        className="inline-flex items-center rounded-full border border-stone-200 bg-stone-100 px-2.5 py-1 text-xs font-semibold text-stone-700"
      >
        <span className="sr-only">{t('deltaSame', { days: daysLabel })}</span>
        <span aria-hidden="true">{t('deltaSameShort')}</span>
      </span>
    );
  }

  const up = delta.direction === 'up';
  const percent = formatPercent(delta.percent, locale);
  const label = t(up ? 'deltaUp' : 'deltaDown', {
    percent,
    days: daysLabel,
  });

  return (
    <span
      data-testid={testId}
      data-direction={delta.direction}
      className={[
        'inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-semibold',
        up
          ? 'border-green-200 bg-green-50 text-green-800'
          : 'border-red-200 bg-red-50 text-red-700',
      ].join(' ')}
    >
      <span className="sr-only">{label}</span>
      <span aria-hidden="true" className="inline-flex items-center gap-1">
        <Icon name={up ? 'moveUp' : 'moveDown'} className="h-3.5 w-3.5" />
        {percent}
      </span>
    </span>
  );
}
