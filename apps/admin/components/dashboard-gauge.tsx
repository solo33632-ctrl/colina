import { getLocale, getTranslations } from 'next-intl/server';
import { formatNumber, formatPercent } from '@/lib/format';
import { ratioPercent } from '@/lib/dashboard-stats';

const RADIUS = 80;
const ARC_LENGTH = Math.PI * RADIUS;
const ARC_PATH = 'M20 100 A80 80 0 0 1 180 100';

// A hand-built semicircle gauge: brand progress on a light track, with the
// percentage as HTML (never SVG text) so numerals are never mirrored. In RTL
// only the arc group is flipped, which makes the fill run from the right edge
// toward the left without touching the labels.
export async function DashboardGauge({
  published,
  total,
  direction,
}: {
  published: number;
  total: number;
  direction: 'ltr' | 'rtl';
}) {
  const t = await getTranslations('Dashboard');
  const locale = (await getLocale()) as 'ar' | 'en';
  const percent = ratioPercent(published, total);
  const filled = (percent / 100) * ARC_LENGTH;
  const percentLabel = formatPercent(percent, locale);
  const publishedLabel = formatNumber(published, locale);
  const totalLabel = formatNumber(total, locale);

  return (
    <div
      data-testid="dashboard-gauge"
      data-direction={direction}
      role="img"
      aria-label={t('gaugeAria', {
        percent: percentLabel,
        published: publishedLabel,
        total: totalLabel,
      })}
      className="flex h-full flex-col items-center justify-center text-center"
    >
      <div className="relative w-full max-w-[13rem]">
        <svg
          viewBox="0 0 200 112"
          aria-hidden="true"
          focusable="false"
          className="block h-auto w-full"
        >
          <g
            transform={
              direction === 'rtl' ? 'translate(200 0) scale(-1 1)' : undefined
            }
          >
            <path
              d={ARC_PATH}
              fill="none"
              strokeWidth="16"
              strokeLinecap="round"
              className="stroke-stone-100"
            />
            {percent > 0 ? (
              <path
                d={ARC_PATH}
                fill="none"
                strokeWidth="16"
                strokeLinecap="round"
                strokeDasharray={`${filled} ${ARC_LENGTH}`}
                className="stroke-brand-600"
              />
            ) : null}
          </g>
        </svg>
        <div className="absolute inset-x-0 bottom-0 flex justify-center pb-1">
          <span
            data-testid="dashboard-gauge-value"
            className="text-3xl font-semibold tracking-tight tabular-nums text-stone-900"
          >
            {percentLabel}
          </span>
        </div>
      </div>
      <p className="mt-2 text-sm font-medium text-stone-800">
        {t('gaugeLabel')}
      </p>
      <p className="mt-1 text-xs text-stone-500">
        {t('gaugeCaption', {
          published: publishedLabel,
          total: totalLabel,
        })}
      </p>
    </div>
  );
}
