import { getLocale, getTranslations } from 'next-intl/server';
import type { DashboardTopMachine } from '@/lib/dashboard-data';
import { formatNumber, formatPercent } from '@/lib/format';
import { Link } from '@/i18n/navigation';
import { Icon } from './icons';
import { InsightsRankedList, type RankedListRow } from './insights-ranked-list';
import { Card } from './ui/card';

// Machine detail pages ranked by the site's own page-view counters. The list
// is the Insights ranked-list component with a thumbnail and edit link added;
// share is intentionally hidden because this card answers "what is popular",
// not "what percentage of all traffic".
export async function DashboardTopMachines({
  machines,
  days,
}: {
  machines: DashboardTopMachine[];
  days: number;
}) {
  const t = await getTranslations('Dashboard');
  const locale = (await getLocale()) as 'ar' | 'en';
  const daysLabel = formatNumber(days, locale);

  const rows: RankedListRow[] = machines.map((machine, index) => {
    const rank = formatNumber(index + 1, locale);
    return {
      key: machine.id,
      rank,
      rankLabel: t('rankLabel', { rank }),
      title: machine.name,
      subtitle: machine.category,
      subtitleMono: false,
      thumbnailUrl: machine.imageUrl,
      href: `/machines/${machine.id}/edit`,
      totalLabel: formatNumber(machine.views, locale),
      shareLabel: formatPercent(0, locale),
      share: 0,
      showShare: false,
    };
  });

  return (
    <Card
      className="h-full min-w-0"
      title={t('topMachinesHeading')}
      action={
        <Link
          href="/machines"
          className="rounded text-sm font-medium text-brand-700 hover:text-brand-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
        >
          {t('viewAll')}
        </Link>
      }
    >
      {machines.length === 0 ? (
        <div
          data-testid="dashboard-top-machines-empty"
          className="mt-6 flex flex-col items-center justify-center gap-3 rounded-2xl bg-stone-50 px-6 py-12 text-center"
        >
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-stone-400 shadow-sm">
            <Icon name="machines" className="h-5 w-5" />
          </span>
          <p className="max-w-xs text-sm text-stone-500">
            {t('topMachinesEmpty', { days: daysLabel })}
          </p>
        </div>
      ) : (
        <div className="mt-2">
          <InsightsRankedList
            rows={rows}
            initialCount={5}
            showMoreLabel={t('showMore')}
            showLessLabel={t('showLess')}
            testId="dashboard-top-machines"
            itemTestId="dashboard-top-machine"
          />
        </div>
      )}
    </Card>
  );
}
