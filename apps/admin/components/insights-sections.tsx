import { getLocale, getTranslations } from 'next-intl/server';
import type {
  TrafficSection,
  TrafficSectionTotal,
} from '@/lib/insights-traffic';
import { formatNumber, formatPercent } from '@/lib/format';
import { InsightsBreakdown } from '@/components/insights-breakdown';

const SECTION_COLORS: Record<TrafficSection, string> = {
  home: 'bg-chart-section-home',
  machines: 'bg-chart-section-machines',
  categories: 'bg-chart-section-categories',
  maintenance: 'bg-chart-section-maintenance',
  contact: 'bg-chart-section-contact',
  other: 'bg-chart-section-other',
};

// A stacked bar gives the shape of the window at a glance; the legend table
// beside it carries the exact numbers, so the breakdown never relies on
// colour alone.
export async function InsightsSections({
  sections,
}: {
  sections: TrafficSectionTotal[];
}) {
  const t = await getTranslations('Insights');
  const locale = (await getLocale()) as 'ar' | 'en';

  const rows = sections.map((section) => ({
    key: section.section,
    label: t(`sectionLabels.${section.section}`),
    total: section.total,
    share: section.share,
    color: SECTION_COLORS[section.section],
    totalLabel: formatNumber(section.total, locale),
    shareLabel: formatPercent(section.share, locale),
  }));

  return (
    <InsightsBreakdown
      rows={rows}
      labelHeader={t('sectionColumn')}
      viewsHeader={t('breakdownViews')}
      shareHeader={t('shareColumn')}
      barTitle={(row) =>
        t('breakdownBarTitle', {
          label: row.label,
          views: row.totalLabel,
          share: row.shareLabel,
        })
      }
      testId="insights-sections"
    />
  );
}
