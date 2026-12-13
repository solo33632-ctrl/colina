import { getLocale, getTranslations } from 'next-intl/server';
import type { SecurityTarget } from '@/lib/insights-security';
import { formatNumber, formatPercent } from '@/lib/format';
import {
  InsightsRankedList,
  type RankedListRow,
} from '@/components/insights-ranked-list';

// The most frequently targeted forms/endpoints, ranked with the same list as
// Top pages. `target` is a code-owned target name, so it is shown verbatim in
// monospace and remains useful when correlated with request logs.
export async function InsightsSecurityTargets({
  targets,
}: {
  targets: SecurityTarget[];
}) {
  const t = await getTranslations('Insights');
  const locale = (await getLocale()) as 'ar' | 'en';

  if (targets.length === 0) {
    return <p className="text-sm text-stone-500">{t('noEvents')}</p>;
  }

  const rows: RankedListRow[] = targets.map((target, index) => ({
    key: target.target,
    rank: formatNumber(index + 1, locale),
    rankLabel: t('rankLabel', { rank: formatNumber(index + 1, locale) }),
    title: target.target,
    totalLabel: formatNumber(target.total, locale),
    shareLabel: formatPercent(target.share, locale),
    share: target.share,
    monospaceTitle: true,
  }));

  return (
    <InsightsRankedList
      rows={rows}
      initialCount={5}
      showMoreLabel={t('showMore')}
      showLessLabel={t('showLess')}
      testId="insights-security-targets"
      itemTestId="insights-security-target"
    />
  );
}
