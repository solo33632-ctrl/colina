import { getLocale, getTranslations } from 'next-intl/server';
import type { PageLabel, TrafficTopPage } from '@/lib/insights-traffic';
import { applyPageNames, loadPageNames } from '@/lib/insights-page-names';
import { formatNumber, formatPercent } from '@/lib/format';
import {
  InsightsRankedList,
  type RankedListRow,
} from '@/components/insights-ranked-list';

// The busiest paths, ranked. The friendly label is a reading aid; the stored
// path stays visible in a muted monospace chip so an operator can still match
// it against the address bar or the sitemap.
//
// Names come from one batched read-only lookup per entity type. A path whose
// detail segment is a cuid never becomes the title: it either resolves to the
// entity's localized name or falls back to a generic type label.
export async function InsightsTopPages({ pages }: { pages: TrafficTopPage[] }) {
  const t = await getTranslations('Insights');
  const locale = (await getLocale()) as 'ar' | 'en';

  if (pages.length === 0) {
    return <p className="text-sm text-stone-500">{t('trafficEmpty')}</p>;
  }

  const namedPages = applyPageNames(pages, await loadPageNames(pages, locale));

  const labelText = (label: PageLabel) => {
    if (label.key === 'unknown') {
      return null;
    }
    return label.name
      ? t(`pageLabels.${label.key}` as never, { name: label.name } as never)
      : t(`pageLabels.${label.key}` as never);
  };

  const rows: RankedListRow[] = namedPages.map((page, index) => ({
    key: page.path,
    rank: formatNumber(index + 1, locale),
    rankLabel: t('rankLabel', { rank: formatNumber(index + 1, locale) }),
    title: labelText(page.label) ?? page.path,
    subtitle: page.path,
    totalLabel: formatNumber(page.total, locale),
    shareLabel: formatPercent(page.share, locale),
    share: page.share,
  }));

  return (
    <InsightsRankedList
      rows={rows}
      initialCount={10}
      showMoreLabel={t('showMore')}
      showLessLabel={t('showLess')}
      testId="insights-top-pages"
      itemTestId="insights-top-page"
    />
  );
}
