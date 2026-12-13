import type { ReactNode } from 'react';
import { getLocale, getTranslations } from 'next-intl/server';
import { trafficChange, type ChangeDirection } from '@/lib/insights-traffic';
import { formatNumber, formatPercent } from '@/lib/format';

// A delta against the previous equal-length window, always stated as words
// and an arrow as well as colour. A pill makes the direction scannable on a
// row of KPI cards; the arrow and the wording keep it readable without hue.
// Shared by the traffic and security sections so both say "no previous data"
// the same way, and so two empty windows read "No change", never "-100%".

function ChangePill({
  direction,
  children,
}: {
  direction: ChangeDirection | null;
  children: ReactNode;
}) {
  const tone =
    direction === 'up'
      ? 'border-green-200 bg-green-50 text-green-800'
      : direction === 'down'
        ? 'border-red-200 bg-red-50 text-red-800'
        : 'border-stone-200 bg-stone-100 text-stone-600';

  return (
    <span
      className={[
        'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium',
        tone,
      ].join(' ')}
    >
      {direction ? (
        <span aria-hidden="true">{direction === 'up' ? '↑' : '↓'}</span>
      ) : null}
      {children}
    </span>
  );
}

// Security events: a percentage is always meaningful enough here, and the
// previous-total wording is not "views".
export async function InsightsChange({
  changePercent,
}: {
  changePercent: number | null;
}) {
  const t = await getTranslations('Insights');
  const locale = await getLocale();

  if (changePercent === null) {
    return <ChangePill direction={null}>{t('noPrevious')}</ChangePill>;
  }

  if (changePercent === 0) {
    return <ChangePill direction={null}>{t('changeSame')}</ChangePill>;
  }

  const direction: ChangeDirection = changePercent > 0 ? 'up' : 'down';
  return (
    <ChangePill direction={direction}>
      {t(direction === 'up' ? 'changeUp' : 'changeDown', {
        percent: formatPercent(Math.abs(changePercent), locale),
      })}
    </ChangePill>
  );
}

// Traffic views: a small previous window gets an absolute count instead of a
// noisy percentage, and a huge jump is capped at ">999%".
export async function TrafficChange({
  current,
  previous,
}: {
  current: number;
  previous: number;
}) {
  const t = await getTranslations('Insights');
  const locale = await getLocale();
  const display = trafficChange(current, previous);

  switch (display.kind) {
    case 'empty':
      return <ChangePill direction={null}>{t('noPrevious')}</ChangePill>;
    case 'same':
      return <ChangePill direction={null}>{t('changeSame')}</ChangePill>;
    case 'absolute':
      return (
        <ChangePill direction={display.direction}>
          {t(display.direction === 'up' ? 'changeUpViews' : 'changeDownViews', {
            count: formatNumber(display.count, locale),
          })}
        </ChangePill>
      );
    case 'percent':
      return (
        <ChangePill direction={display.direction}>
          {t(display.direction === 'up' ? 'changeUp' : 'changeDown', {
            percent: `${display.capped ? '>' : ''}${formatPercent(
              display.percent,
              locale
            )}`,
          })}
        </ChangePill>
      );
  }
}

// The average moves by exactly the same percentage as the total over a fixed
// number of days, so the total's percentage can be reused without inventing a
// second comparison. Absolute-count wording would be wrong here ("10 views"
// versus "1.4 views/day"), hence a dedicated percent-only line.
export async function TrafficAverageChange({
  current,
  previous,
}: {
  current: number;
  previous: number;
}) {
  const t = await getTranslations('Insights');
  const locale = await getLocale();

  if (previous <= 0) {
    return (
      <ChangePill direction={null}>
        {current <= 0 ? t('changeSame') : t('noPrevious')}
      </ChangePill>
    );
  }
  if (current === previous) {
    return <ChangePill direction={null}>{t('changeSame')}</ChangePill>;
  }

  const direction: ChangeDirection = current > previous ? 'up' : 'down';
  const percent = Math.round(((current - previous) / previous) * 100);
  return (
    <ChangePill direction={direction}>
      {t(direction === 'up' ? 'changeUp' : 'changeDown', {
        percent: formatPercent(Math.abs(percent), locale),
      })}
    </ChangePill>
  );
}
