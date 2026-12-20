import { prisma } from '@colina/db';
import {
  padDailySeries,
  totalViews,
  trafficWindows,
  viewsPerDay,
} from './insights-traffic';
import { isLeadStatus, type LeadStatus } from './lead-status';
import {
  DASHBOARD_PERIOD_DAYS,
  emptyStatusCounts,
  mergeLatestRequests,
  topMachinePaths,
  type DashboardLeadRow,
} from './dashboard-stats';
import {
  PUBLIC_CATEGORY_WHERE,
  PUBLIC_MACHINE_WHERE,
} from './public-visibility';

// Stage 6b: the dashboard's read-only queries.
//
// Every function reduces the table in SQL (count / groupBy / aggregate) and
// returns only what the page displays. The page still owns permissions: these
// helpers run only after `requirePermission('dashboard:read')` succeeds.

export type DashboardTraffic = {
  days: number;
  total: number;
  previousTotal: number;
  series: Array<{ date: Date; count: number }>;
  previousSeries: Array<{ date: Date; count: number }>;
};

/** Page views for the current 30 days plus the immediately previous 30. */
export async function loadDashboardTraffic(
  now: Date = new Date()
): Promise<DashboardTraffic> {
  const windows = trafficWindows(DASHBOARD_PERIOD_DAYS, now);
  const [total, previousTotal, daily, previousDaily] = await Promise.all([
    totalViews(windows.current),
    totalViews(windows.previous),
    viewsPerDay(windows.current),
    viewsPerDay(windows.previous),
  ]);

  return {
    days: DASHBOARD_PERIOD_DAYS,
    total,
    previousTotal,
    series: padDailySeries(daily, windows.current),
    previousSeries: padDailySeries(previousDaily, windows.previous),
  };
}

export type DashboardRequests = {
  current: number;
  previous: number;
  counts: Record<LeadStatus, number>;
};

/**
 * Customer requests (both inboxes) in the current and previous 30-day
 * windows, plus the current window's per-status counts for the breakdown.
 */
export async function loadDashboardRequests(
  now: Date = new Date()
): Promise<DashboardRequests> {
  const windows = trafficWindows(DASHBOARD_PERIOD_DAYS, now);
  const windowWhere = (range: { from: Date; to: Date }) => ({
    createdAt: { gte: range.from, lt: range.to },
  });

  const [contactGroups, requestGroups, previousContacts, previousRequests] =
    await Promise.all([
      prisma.contactMessage.groupBy({
        by: ['status'],
        where: windowWhere(windows.current),
        _count: { _all: true },
      }),
      prisma.maintenanceRequest.groupBy({
        by: ['status'],
        where: windowWhere(windows.current),
        _count: { _all: true },
      }),
      prisma.contactMessage.count({
        where: windowWhere(windows.previous),
      }),
      prisma.maintenanceRequest.count({
        where: windowWhere(windows.previous),
      }),
    ]);

  const counts = emptyStatusCounts();
  for (const row of [...contactGroups, ...requestGroups]) {
    if (isLeadStatus(row.status)) {
      counts[row.status] += row._count._all;
    }
  }
  const current = counts.NEW + counts.IN_PROGRESS + counts.RESOLVED;

  return {
    current,
    previous: previousContacts + previousRequests,
    counts,
  };
}

export type DashboardPublishing = {
  totalMachines: number;
  publishedMachines: number;
  publishedCategories: number;
};

/** Current publish-state totals; no historical publish timestamp exists. */
export async function loadDashboardPublishing(): Promise<DashboardPublishing> {
  const [totalMachines, publishedMachines, publishedCategories] =
    await Promise.all([
      prisma.machine.count(),
      // Same public predicate as apps/web: a published machine in a draft
      // category is not visible on the public site.
      prisma.machine.count({ where: PUBLIC_MACHINE_WHERE }),
      prisma.machineCategory.count({ where: PUBLIC_CATEGORY_WHERE }),
    ]);

  return { totalMachines, publishedMachines, publishedCategories };
}

export type DashboardTopMachine = {
  id: string;
  slug: string;
  name: string;
  category: string;
  imageUrl: string | null;
  views: number;
};

/**
 * Machine detail pages ranked by real page views in the current window.
 * Paths whose machine no longer exists are dropped rather than rendered as a
 * dead link; one batched lookup resolves the readable name, category and first
 * image for the surviving rows.
 */
export async function loadDashboardTopMachines(
  locale: 'ar' | 'en',
  now: Date = new Date(),
  limit = 5
): Promise<DashboardTopMachine[]> {
  const window = trafficWindows(DASHBOARD_PERIOD_DAYS, now).current;
  const grouped = await prisma.pageViewDaily.groupBy({
    by: ['path'],
    where: {
      date: { gte: window.from, lt: window.to },
      path: { startsWith: '/machines/' },
    },
    _sum: { count: true },
    orderBy: [{ _sum: { count: 'desc' } }, { path: 'asc' }],
    take: Math.max(limit * 10, 20),
  });

  const ranked = topMachinePaths(
    grouped.map((row) => ({
      path: row.path,
      total: row._sum.count ?? 0,
    })),
    Math.max(limit * 10, 20)
  );
  if (ranked.length === 0) {
    return [];
  }

  const slugs = ranked.map((row) => row.slug);
  const machines = await prisma.machine.findMany({
    where: { slug: { in: slugs } },
    select: {
      id: true,
      slug: true,
      nameAr: true,
      nameEn: true,
      category: { select: { nameAr: true, nameEn: true } },
      images: {
        select: { url: true },
        orderBy: { position: 'asc' },
        take: 1,
      },
    },
  });

  const bySlug = new Map(machines.map((machine) => [machine.slug, machine]));
  const rows: DashboardTopMachine[] = [];
  for (const rank of ranked) {
    const machine = bySlug.get(rank.slug);
    if (!machine) {
      continue;
    }
    rows.push({
      id: machine.id,
      slug: machine.slug,
      name: locale === 'ar' ? machine.nameAr : machine.nameEn,
      category:
        locale === 'ar' ? machine.category.nameAr : machine.category.nameEn,
      imageUrl: machine.images[0]?.url ?? null,
      views: rank.total,
    });
    if (rows.length === limit) {
      break;
    }
  }
  return rows;
}

/** Newest requests from both inboxes, merged newest-first. */
export async function loadDashboardLatestRequests(
  limit = 5
): Promise<DashboardLeadRow[]> {
  const [contacts, requests] = await Promise.all([
    prisma.contactMessage.findMany({
      orderBy: { createdAt: 'desc' },
      take: limit,
      select: { id: true, name: true, status: true, createdAt: true },
    }),
    prisma.maintenanceRequest.findMany({
      orderBy: { createdAt: 'desc' },
      take: limit,
      select: {
        id: true,
        name: true,
        status: true,
        createdAt: true,
        machineModel: true,
      },
    }),
  ]);

  return mergeLatestRequests(contacts, requests, limit);
}
