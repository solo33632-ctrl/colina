import { getLocale, getTranslations } from 'next-intl/server';
import type { SecurityEventType } from '@colina/db';
import {
  SECURITY_EVENT_TYPES,
  type SecurityTypeCounts,
} from '@/lib/insights-security';
import { formatNumber } from '@/lib/format';
import { Link } from '@/i18n/navigation';

// Event-type filter as links rather than a form: every choice is a URL, so it
// survives a refresh and the browser's back button. Counts describe the whole
// window, not the current filter, so the other types stay comparable. The
// shared range rides along on every option, and selecting a type starts again
// at page 1.
export async function InsightsSecurityFilter({
  selected,
  rangeDays,
  counts,
  total,
}: {
  selected?: SecurityEventType;
  rangeDays: number;
  counts: SecurityTypeCounts;
  total: number;
}) {
  const t = await getTranslations('Insights');
  const locale = (await getLocale()) as 'ar' | 'en';

  const href = (type?: SecurityEventType) => {
    const query = new URLSearchParams();
    query.set('range', String(rangeDays));
    if (type) {
      query.set('type', type);
    }
    return `/insights?${query.toString()}`;
  };

  const options: Array<{
    type?: SecurityEventType;
    label: string;
    count: number;
  }> = [
    { label: t('allTypes'), count: total },
    ...SECURITY_EVENT_TYPES.map((type) => ({
      type,
      label: t(`eventTypes.${type}`),
      count: counts[type] ?? 0,
    })),
  ];

  return (
    <nav
      aria-label={t('filterByType')}
      data-testid="insights-security-filter"
      className="flex flex-wrap gap-2"
    >
      {options.map((option) => {
        const active = option.type === selected;
        return (
          <Link
            key={option.type ?? 'all'}
            href={href(option.type)}
            aria-current={active ? 'page' : undefined}
            className={[
              'inline-flex min-h-10 items-center gap-2 rounded-xl border px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600',
              active
                ? 'border-brand-700 bg-gradient-to-b from-brand-600 to-brand-700 text-white shadow-sm shadow-brand-900/20'
                : 'border-stone-200 bg-white text-stone-700 shadow-sm hover:border-stone-300 hover:bg-stone-50',
            ].join(' ')}
          >
            {option.label}
            <span
              className={[
                'rounded-full px-1.5 py-0.5 text-[11px] tabular-nums',
                active
                  ? 'bg-white/20 text-white'
                  : 'bg-stone-100 text-stone-600',
              ].join(' ')}
            >
              {formatNumber(option.count, locale)}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}
