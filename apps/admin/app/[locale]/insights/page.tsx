import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { Container } from '@colina/ui';
import { Card } from '@/components/ui/card';
import { InsightsLocaleSplit } from '@/components/insights-locale-split';
import { InsightsSections } from '@/components/insights-sections';
import { InsightsSecurityChart } from '@/components/insights-security-chart';
import { InsightsSecurityEvents } from '@/components/insights-security-events';
import { InsightsSecurityFilter } from '@/components/insights-security-filter';
import { InsightsSecurityKpis } from '@/components/insights-security-kpis';
import { InsightsSecurityTargets } from '@/components/insights-security-targets';
import { InsightsTopPages } from '@/components/insights-top-pages';
import { InsightsTrafficKpis } from '@/components/insights-traffic-kpis';
import { InsightsTrendChart } from '@/components/insights-trend-chart';
import { Icon } from '@/components/icons';
import { ListPagination } from '@/components/list-pagination';
import { Link } from '@/i18n/navigation';
import { requirePermission } from '@/lib/permissions';
import {
  loadSecurityReport,
  parseEventType,
  parsePage,
  type SecurityTypeCounts,
} from '@/lib/insights-security';
import {
  loadTrafficReport,
  parseTrafficRange,
  TRAFFIC_RANGE_DAYS,
} from '@/lib/insights-traffic';
import { formatTime } from '@/lib/format';
import { sectionMetadata } from '@/lib/metadata';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return sectionMetadata(locale, 'Insights', 'heading');
}

type Props = {
  searchParams: Promise<{ range?: string; type?: string; page?: string }>;
};

// Traffic and security on one page, answering the two questions an operator
// actually has: is anyone looking at the site, and is anyone trying to break
// it. Both read the same date range, because comparing "traffic dipped" with
// "blocked requests spiked" only means anything over one window.
export default async function InsightsPage({ searchParams }: Props) {
  const t = await getTranslations('Insights');

  // Second super-admin-only page in the panel (the audit log is the first).
  // It shows masked addresses and the shape of an attack, so an editor is
  // refused with the same explanatory card rather than a bare 403 — and, as
  // on the audit log, none of the queries below run for them.
  const session = await requirePermission('insights:read');
  if (!session) {
    return (
      <main id="main-content" tabIndex={-1} className="outline-none">
        <Container className="max-w-2xl py-16">
          <Card
            title={t('notAuthorizedTitle')}
            description={t('notAuthorizedDescription')}
          />
        </Container>
      </main>
    );
  }

  const params = await searchParams;
  const days = parseTrafficRange(params.range);
  const eventType = parseEventType(params.type);
  const page = parsePage(params.page);
  const now = new Date();
  const locale = (await getLocale()) as 'ar' | 'en';

  const [report, security] = await Promise.all([
    loadTrafficReport(days, now),
    // The KPIs describe the shape of the whole window; only the events list
    // below answers to the type filter. Filtering the cards too would make
    // the other types read zero the moment a filter is applied.
    loadSecurityReport(days, { type: eventType, page }, now),
  ]);

  // Every link on this page carries the other controls forward, so switching
  // the range or the filter never silently resets the page number.
  const href = (overrides: {
    range?: number;
    type?: string | null;
    page?: number;
  }) => {
    const query = new URLSearchParams();
    query.set('range', String(overrides.range ?? days));
    const type = overrides.type === undefined ? eventType : overrides.type;
    if (type) {
      query.set('type', type);
    }
    if (overrides.page) {
      query.set('page', String(overrides.page));
    }
    return `/insights?${query.toString()}`;
  };

  const updatedTime = formatTime(now, locale);

  return (
    <main id="main-content" tabIndex={-1} className="outline-none">
      <Container className="py-10">
        <header className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0 max-w-3xl">
            <h1 className="text-2xl font-bold tracking-tight text-stone-900">
              {t('heading')}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-stone-600">
              {t('intro')}
            </p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center lg:flex-col lg:items-end">
            <nav
              aria-label={t('rangeLabel')}
              data-testid="insights-range-switch"
              className="inline-flex w-fit rounded-xl border border-stone-200 bg-stone-100/80 p-1"
            >
              {TRAFFIC_RANGE_DAYS.map((option) => {
                const active = option === days;
                return (
                  <Link
                    key={option}
                    href={href({ range: option })}
                    aria-current={active ? 'page' : undefined}
                    className={[
                      'rounded-lg px-3.5 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600',
                      active
                        ? 'bg-gradient-to-b from-brand-600 to-brand-700 text-white shadow-sm shadow-brand-900/20'
                        : 'text-stone-700 hover:bg-white/80',
                    ].join(' ')}
                  >
                    {t(`rangesShort.${option}` as never)}
                  </Link>
                );
              })}
            </nav>
            <p className="inline-flex items-center gap-1.5 text-xs text-stone-500">
              <Icon name="clock" className="h-4 w-4" />
              {t('updatedAt', { time: updatedTime })}
            </p>
          </div>
        </header>

        <section aria-labelledby="insights-traffic-heading" className="mt-10">
          <div className="max-w-3xl">
            <h2
              id="insights-traffic-heading"
              className="text-xl font-semibold tracking-tight text-stone-900"
            >
              {t('trafficHeading')}
            </h2>
            <p className="mt-1 text-sm leading-relaxed text-stone-500">
              {t('trafficDescription')}
            </p>
          </div>

          <InsightsTrafficKpis report={report} />

          <section aria-labelledby="insights-trend-heading" className="mt-8">
            <h3
              id="insights-trend-heading"
              className="text-sm font-semibold text-stone-700"
            >
              {t('trendHeading')}
            </h3>
            <Card className="mt-4 min-w-0">
              <InsightsTrendChart report={report} />
            </Card>
          </section>

          <div className="mt-8 grid min-w-0 items-stretch gap-6 xl:grid-cols-2">
            <section
              aria-labelledby="insights-sections-heading"
              className="min-w-0"
            >
              <h3
                id="insights-sections-heading"
                className="text-sm font-semibold text-stone-700"
              >
                {t('sectionsHeading')}
              </h3>
              <Card className="mt-4 h-full">
                <InsightsSections sections={report.sections} />
              </Card>
            </section>

            <section
              aria-labelledby="insights-locale-heading"
              className="min-w-0"
            >
              <h3
                id="insights-locale-heading"
                className="text-sm font-semibold text-stone-700"
              >
                {t('localeSplitHeading')}
              </h3>
              <Card className="mt-4 h-full">
                <InsightsLocaleSplit locales={report.locales} />
              </Card>
            </section>
          </div>

          <section
            aria-labelledby="insights-top-pages-heading"
            className="mt-8 min-w-0"
          >
            <h3
              id="insights-top-pages-heading"
              className="text-sm font-semibold text-stone-700"
            >
              {t('topPagesHeading')}
            </h3>
            <Card className="mt-4">
              <InsightsTopPages pages={report.topPages} />
            </Card>
          </section>
        </section>

        <section aria-labelledby="insights-security-heading" className="mt-12">
          <div className="max-w-3xl">
            <h2
              id="insights-security-heading"
              className="text-xl font-semibold tracking-tight text-stone-900"
            >
              {t('securityHeading')}
            </h2>
            <p className="mt-1 text-sm leading-relaxed text-stone-500">
              {t('securityDescription')}
            </p>
          </div>

          <InsightsSecurityKpis report={security} />

          {security.total === 0 ? (
            <div data-testid="insights-security-all-clear">
              <Card className="mt-6">
                <p className="text-base font-semibold text-stone-900">
                  {t('securityAllClearTitle')}
                </p>
                <p className="mt-1 text-sm text-stone-600">
                  {t('securityAllClearDetail')}
                </p>
              </Card>
            </div>
          ) : (
            <>
              <div className="mt-8 grid min-w-0 gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
                <section
                  aria-labelledby="insights-security-trend-heading"
                  className="min-w-0"
                >
                  <h3
                    id="insights-security-trend-heading"
                    className="text-sm font-semibold text-stone-700"
                  >
                    {t('securityTrendHeading')}
                  </h3>
                  <Card className="mt-4 min-w-0">
                    <InsightsSecurityChart report={security} />
                  </Card>
                </section>

                <section aria-labelledby="insights-security-targets-heading">
                  <h3
                    id="insights-security-targets-heading"
                    className="text-sm font-semibold text-stone-700"
                  >
                    {t('securityTopTargetsHeading')}
                  </h3>
                  <Card className="mt-4">
                    <InsightsSecurityTargets targets={security.topTargets} />
                  </Card>
                </section>
              </div>

              <div className="mt-8">
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <h3 className="text-sm font-semibold text-stone-700">
                    {t('eventsHeading')}
                  </h3>
                  <InsightsSecurityFilter
                    selected={eventType}
                    rangeDays={days}
                    total={security.total}
                    counts={
                      Object.fromEntries(
                        security.types.map((row) => [row.type, row.total])
                      ) as SecurityTypeCounts
                    }
                  />
                </div>

                {security.events.rows.length === 0 ? (
                  <Card
                    className="mt-6"
                    description={t('eventsEmptyFiltered')}
                  />
                ) : (
                  <>
                    <InsightsSecurityEvents
                      events={security.events.rows}
                      now={now}
                    />
                    <ListPagination
                      page={security.events.page}
                      totalPages={security.events.totalPages}
                      buildHref={(target) => href({ page: target })}
                    />
                  </>
                )}
              </div>
            </>
          )}
        </section>
      </Container>
    </main>
  );
}
