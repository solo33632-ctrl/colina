import { getLocale, getTranslations } from 'next-intl/server';
import type { SecurityEventType } from '@colina/db';
import type { SecurityReport } from '@/lib/insights-security';
import { formatNumber } from '@/lib/format';
import { Icon } from '@/components/icons';
import { InsightsChange } from '@/components/insights-change';
import { MetricCard } from '@/components/metric-card';

const TYPE_TEST_IDS: Record<SecurityEventType, string> = {
  RATE_LIMITED: 'insights-security-rate-limited',
  HONEYPOT_CAUGHT: 'insights-security-honeypot-caught',
  LOGIN_FAILED: 'insights-security-login-failed',
};

const TYPE_TONES: Record<SecurityEventType, 'amber' | 'red'> = {
  RATE_LIMITED: 'amber',
  HONEYPOT_CAUGHT: 'amber',
  LOGIN_FAILED: 'red',
};

// The total and one card per stored type. A card is tinted only when it has
// something to report; zero stays neutral white with a Latin "0", a muted
// "No events" caption and a small green check. Every delta is written out, so
// an operator does not have to infer direction from a colour.
export async function InsightsSecurityKpis({
  report,
}: {
  report: SecurityReport;
}) {
  const t = await getTranslations('Insights');
  const locale = (await getLocale()) as 'ar' | 'en';

  const noEvents = (
    <span className="inline-flex items-center gap-1.5 text-xs text-stone-500">
      <span className="flex h-4 w-4 items-center justify-center rounded-full bg-green-50 text-green-700">
        <Icon name="check" className="h-3 w-3" />
      </span>
      {t('noEvents')}
    </span>
  );

  return (
    <div className="mt-5 grid items-stretch gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <MetricCard
        label={t('totalEvents')}
        value={formatNumber(report.total, locale)}
        tone="neutral"
        testId="insights-security-total"
        detail={<InsightsChange changePercent={report.changePercent} />}
        caption={report.total === 0 ? noEvents : t('securityTotalDetail')}
      />
      {report.types.map((row) => (
        <MetricCard
          key={row.type}
          label={t(`eventTypes.${row.type}`)}
          value={formatNumber(row.total, locale)}
          tone={row.total > 0 ? TYPE_TONES[row.type] : 'neutral'}
          testId={TYPE_TEST_IDS[row.type]}
          detail={
            <div className="grid gap-1">
              <InsightsChange changePercent={row.changePercent} />
              <span className="text-xs leading-relaxed text-stone-600">
                {t(`eventTypeHints.${row.type}`)}
              </span>
            </div>
          }
          caption={row.total === 0 ? noEvents : undefined}
        />
      ))}
    </div>
  );
}
