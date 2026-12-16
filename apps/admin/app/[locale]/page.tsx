import type { Metadata } from 'next';
import { prisma } from '@colina/db';
import { hasLocale } from 'next-intl';
import { notFound, redirect } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { Container } from '@colina/ui';
import { Button } from '@/components/ui/button';
import { DashboardBreakdownCard } from '@/components/dashboard-breakdown';
import { DashboardDelta } from '@/components/dashboard-delta';
import { DashboardGauge } from '@/components/dashboard-gauge';
import { DashboardHeader } from '@/components/dashboard-header';
import {
  DashboardKpiCard,
  type DashboardKpi,
} from '@/components/dashboard-kpi-card';
import { DashboardLatestRequests } from '@/components/dashboard-latest-requests';
import { DashboardTopMachines } from '@/components/dashboard-top-machines';
import { DashboardTrendCard } from '@/components/dashboard-trend-card';
import { routing } from '@/i18n/routing';
import { getPathname } from '@/i18n/navigation';
import { requirePermission } from '@/lib/permissions';
import { countAwaitingReview } from '@/lib/awaiting-review';
import { formatLongDate, formatNumber, hoursAgo } from '@/lib/format';
import {
  loadDashboardLatestRequests,
  loadDashboardPublishing,
  loadDashboardRequests,
  loadDashboardTopMachines,
  loadDashboardTraffic,
} from '@/lib/dashboard-data';
import { Icon, type IconName } from '@/components/icons';
import {
  RecentActivityPanel,
  type ActivityEntry,
} from '@/components/recent-activity-panel';
import { StatCard } from '@/components/stat-card';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }
  const t = await getTranslations({ locale, namespace: 'Dashboard' });
  return { title: t('title'), description: t('description') };
}

const RECENT_LIMIT = 5;

export default async function AdminHomePage() {
  const t = await getTranslations('Dashboard');

  // Stage 4a: the dashboard is not an editor screen. An editor is sent to the
  // machines list before any count or lead query runs.
  const session = await requirePermission('dashboard:read');
  if (!session) {
    const locale = await getLocale();
    redirect(`/${locale}/machines`);
  }

  // Only SUPER_ADMIN holds dashboard:read, so the audit panel below is
  // always allowed here; keeping the variable makes that explicit.
  const isSuperAdmin = session.user.role === 'SUPER_ADMIN';
  const locale = (await getLocale()) as 'ar' | 'en';
  const now = new Date();

  const [
    categoryCount,
    machineCount,
    partnerCount,
    serviceCount,
    newsCount,
    agentCount,
    newContactCount,
    newRequestCount,
    unresolvedErrorCount,
    recentActivity,
    dashboardTraffic,
    dashboardRequests,
    publishing,
    topMachines,
    latestRequests,
    pendingReview,
  ] = await Promise.all([
    prisma.machineCategory.count(),
    prisma.machine.count(),
    prisma.partner.count(),
    prisma.maintenanceService.count(),
    prisma.newsPost.count(),
    prisma.agent.count(),
    prisma.contactMessage.count({ where: { status: 'NEW' } }),
    prisma.maintenanceRequest.count({ where: { status: 'NEW' } }),
    // Stage 4f: the small dashboard card. "Seen in the last 24 hours" is
    // based on lastSeenAt, so an old resolved-then-reopened error does not
    // inflate today's number.
    prisma.errorLog.count({
      where: {
        resolved: false,
        lastSeenAt: { gte: hoursAgo(24) },
      },
    }),
    isSuperAdmin
      ? prisma.auditLog.findMany({
          orderBy: { createdAt: 'desc' },
          take: RECENT_LIMIT,
          include: { adminUser: { select: { email: true } } },
        })
      : Promise.resolve([]),
    loadDashboardTraffic(now),
    loadDashboardRequests(now),
    loadDashboardPublishing(),
    loadDashboardTopMachines(locale, now),
    loadDashboardLatestRequests(RECENT_LIMIT),
    countAwaitingReview(),
  ]);

  const activity: ActivityEntry[] = recentActivity.map((entry) => ({
    id: entry.id,
    action: entry.action,
    entity: entry.entity,
    details: entry.details,
    createdAt: entry.createdAt,
    adminEmail: entry.adminUser?.email ?? null,
  }));

  // New leads and pending review are the two tiles with a queue behind them.
  const stats: {
    href: string;
    label: string;
    count: number;
    icon: IconName;
    highlighted?: boolean;
  }[] = [
    {
      // Stage 5c: editor submissions waiting for the owner's decision.
      href: '/review',
      label: t('awaitingReview'),
      count: pendingReview.total,
      icon: 'check',
      highlighted: pendingReview.total > 0,
    },
    {
      // The leads inbox already reads `?status=`, so the tile can drop the
      // operator straight onto the untouched queue.
      href: '/leads?status=NEW',
      label: t('newLeads'),
      count: newContactCount + newRequestCount,
      icon: 'leads',
      highlighted: true,
    },
    {
      href: '/categories',
      label: t('categories'),
      count: categoryCount,
      icon: 'categories',
    },
    {
      href: '/machines',
      label: t('machines'),
      count: machineCount,
      icon: 'machines',
    },
    {
      href: '/partners',
      label: t('partners'),
      count: partnerCount,
      icon: 'partners',
    },
    {
      href: '/services',
      label: t('services'),
      count: serviceCount,
      icon: 'services',
    },
    { href: '/news', label: t('news'), count: newsCount, icon: 'news' },
    { href: '/agents', label: t('agents'), count: agentCount, icon: 'agents' },
    {
      href: '/errors',
      label: t('unresolvedErrors'),
      count: unresolvedErrorCount,
      icon: 'errors',
    },
  ];

  const newMachineHref = await getPathname({
    locale,
    href: '/machines/new',
  });
  const newCategoryHref = await getPathname({
    locale,
    href: '/categories/new',
  });

  const kpiIcon = (name: IconName) => (
    <span
      aria-hidden="true"
      className="flex h-10 w-10 items-center justify-center rounded-xl border border-brand-100 bg-brand-50 text-brand-700"
    >
      <Icon name={name} className="h-5 w-5" />
    </span>
  );

  const kpis: DashboardKpi[] = [
    {
      key: 'requests',
      label: t('kpiRequests'),
      value: formatNumber(dashboardRequests.current, locale),
      icon: kpiIcon('leads'),
      delta: (
        <DashboardDelta
          current={dashboardRequests.current}
          previous={dashboardRequests.previous}
          testId="dashboard-requests-delta"
        />
      ),
      testId: 'dashboard-kpi-requests',
    },
    {
      key: 'views',
      label: t('kpiPageViews'),
      value: formatNumber(dashboardTraffic.total, locale),
      icon: kpiIcon('insights'),
      delta: (
        <DashboardDelta
          current={dashboardTraffic.total}
          previous={dashboardTraffic.previousTotal}
          testId="dashboard-views-delta"
        />
      ),
      testId: 'dashboard-kpi-views',
    },
    {
      key: 'machines',
      label: t('kpiPublishedMachines'),
      value: formatNumber(publishing.publishedMachines, locale),
      icon: kpiIcon('machines'),
      testId: 'dashboard-kpi-machines',
    },
    {
      key: 'categories',
      label: t('kpiPublishedCategories'),
      value: formatNumber(publishing.publishedCategories, locale),
      icon: kpiIcon('categories'),
      testId: 'dashboard-kpi-categories',
    },
  ];

  const displayName = session.user.name?.trim() || session.user.email;

  return (
    <main id="main-content" tabIndex={-1} className="outline-none">
      <Container className="py-10">
        <DashboardHeader
          greeting={t('greeting', { name: displayName })}
          date={formatLongDate(now, locale)}
          dateTime={now.toISOString().slice(0, 10)}
          actions={
            <>
              <Button href={newMachineHref} size="sm">
                <Icon name="plus" className="me-1.5 h-4 w-4" />
                {t('quickNewMachine')}
              </Button>
              <Button href={newCategoryHref} size="sm" variant="secondary">
                <Icon name="plus" className="me-1.5 h-4 w-4" />
                {t('quickNewCategory')}
              </Button>
            </>
          }
        />

        <DashboardKpiCard
          heading={t('overviewHeading')}
          kpis={kpis}
          gauge={
            <DashboardGauge
              published={publishing.publishedMachines}
              total={publishing.totalMachines}
              direction={locale === 'ar' ? 'rtl' : 'ltr'}
            />
          }
        />

        <div className="mt-6 grid min-w-0 gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <DashboardTrendCard traffic={dashboardTraffic} />
          <DashboardBreakdownCard
            requests={dashboardRequests}
            days={dashboardTraffic.days}
          />
        </div>

        <div className="mt-6 grid min-w-0 gap-6 lg:grid-cols-2">
          <DashboardTopMachines
            machines={topMachines}
            days={dashboardTraffic.days}
          />
          <DashboardLatestRequests requests={latestRequests} />
        </div>

        <section aria-labelledby="dashboard-content-heading" className="mt-10">
          <div className="max-w-3xl">
            <h2
              id="dashboard-content-heading"
              className="text-xl font-semibold tracking-tight text-stone-900"
            >
              {t('contentHeading')}
            </h2>
            <p className="mt-1 text-sm leading-relaxed text-stone-500">
              {t('contentDescription')}
            </p>
          </div>

          <ul className="mt-5 grid grid-cols-2 gap-4 lg:grid-cols-4">
            {stats.map((stat) => (
              <li key={stat.href}>
                <StatCard {...stat} />
              </li>
            ))}
          </ul>
        </section>

        {isSuperAdmin ? (
          <div className="mt-6">
            <RecentActivityPanel entries={activity} />
          </div>
        ) : null}
      </Container>
    </main>
  );
}
