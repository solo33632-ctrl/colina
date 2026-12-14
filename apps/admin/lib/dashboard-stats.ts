import { LEAD_STATUSES, type LeadStatus } from './lead-status';

// Stage 6b: pure arithmetic and row-shaping for the dashboard.
//
// Everything here is deliberately free of Prisma, next-intl and React so the
// edge cases that make a dashboard lie — zero previous periods, an empty
// breakdown, an all-zero gauge, a deleted machine still present in the
// page-view table — are unit-tested without a database or a browser.

/** The dashboard's comparison window, used for every trend and delta. */
export const DASHBOARD_PERIOD_DAYS = 30;

export type DashboardDelta =
  | { direction: 'up' | 'down' | 'same'; percent: number }
  | { direction: 'none' };

/**
 * Change against the immediately previous equal period.
 *
 * `none` means "cannot be computed", not "no change": a previous window with
 * zero rows must not render as a fake -100%. Two empty windows are a real
 * zero change. Percentages are one decimal place; direction is carried
 * separately so the caller can choose the arrow, colour and wording.
 */
export function dashboardDelta(
  current: number,
  previous: number
): DashboardDelta {
  if (!Number.isFinite(current) || !Number.isFinite(previous)) {
    return { direction: 'none' };
  }
  if (previous <= 0) {
    return current <= 0
      ? { direction: 'same', percent: 0 }
      : { direction: 'none' };
  }

  const difference = current - previous;
  if (difference === 0) {
    return { direction: 'same', percent: 0 };
  }

  const percent = Math.round(Math.abs((difference / previous) * 100) * 10) / 10;
  return { direction: difference > 0 ? 'up' : 'down', percent };
}

/**
 * A 0–100 share, one decimal, clamped safely. A zero denominator is an empty
 * population (the gauge starts at 0%), never a division error.
 */
export function ratioPercent(part: number, total: number): number {
  if (
    !Number.isFinite(part) ||
    !Number.isFinite(total) ||
    total <= 0 ||
    part <= 0
  ) {
    return 0;
  }
  const bounded = Math.min(part, total);
  return Math.round((bounded / total) * 1000) / 10;
}

export type StatusBreakdownRow = {
  status: LeadStatus;
  total: number;
  /** Share of the window's requests, 0–100, one decimal. */
  share: number;
};

/**
 * One row per stored status, including statuses with no rows, so the card
 * always describes the whole enum instead of silently hiding a quiet state.
 */
export function statusBreakdown(counts: Partial<Record<LeadStatus, number>>): {
  rows: StatusBreakdownRow[];
  total: number;
} {
  const safe = LEAD_STATUSES.map((status) => ({
    status,
    total: Math.max(0, counts[status] ?? 0),
  }));
  const total = safe.reduce((sum, row) => sum + row.total, 0);

  return {
    total,
    rows: safe.map((row) => ({
      ...row,
      share: ratioPercent(row.total, total),
    })),
  };
}

export function emptyStatusCounts(): Record<LeadStatus, number> {
  return Object.fromEntries(
    LEAD_STATUSES.map((status) => [status, 0])
  ) as Record<LeadStatus, number>;
}

/** The slug of a machine detail route; anything else is not a machine page. */
export function machineSlugFromPath(path: string): string | null {
  const clean = path.split(/[?#]/, 1)[0];
  const prefix = '/machines/';
  if (!clean.startsWith(prefix)) {
    return null;
  }
  const slug = clean.slice(prefix.length);
  if (!slug || slug.includes('/')) {
    return null;
  }
  return slug;
}

export type MachinePathTotal = { slug: string; total: number };

/**
 * Ranks machine paths by real views. Duplicate paths (different locales are
 * already summed by SQL, but a caller may pass raw rows) are folded by slug;
 * zero-view rows are dropped, and ties sort by slug so the order is stable.
 */
export function topMachinePaths(
  rows: Array<{ path: string; total: number }>,
  limit = 5
): MachinePathTotal[] {
  const totals = new Map<string, number>();
  for (const row of rows) {
    const slug = machineSlugFromPath(row.path);
    if (!slug || !Number.isFinite(row.total) || row.total <= 0) {
      continue;
    }
    totals.set(slug, (totals.get(slug) ?? 0) + row.total);
  }

  return [...totals.entries()]
    .map(([slug, total]) => ({ slug, total }))
    .sort((a, b) => b.total - a.total || a.slug.localeCompare(b.slug))
    .slice(0, Math.max(0, limit));
}

export type DashboardLeadSource = {
  id: string;
  name: string;
  status: string;
  createdAt: Date;
};

export type DashboardLeadRow = DashboardLeadSource & {
  kind: 'contact' | 'maintenance';
  /** The stored machine/subject, only for maintenance requests. */
  machineModel: string | null;
};

/**
 * Merges the newest rows of the two lead tables exactly like the leads inbox:
 * each table is already newest-first, then the two streams are merged and
 * limited. A row outside its own table's newest N cannot be in the overall
 * newest N, so taking N per table first is still exact.
 */
export function mergeLatestRequests(
  contacts: DashboardLeadSource[],
  requests: Array<DashboardLeadSource & { machineModel: string | null }>,
  limit = 5
): DashboardLeadRow[] {
  const merged: DashboardLeadRow[] = [
    ...contacts.map((lead) => ({
      ...lead,
      kind: 'contact' as const,
      machineModel: null,
    })),
    ...requests.map((lead) => ({
      ...lead,
      kind: 'maintenance' as const,
    })),
  ];

  return merged
    .sort(
      (a, b) =>
        b.createdAt.getTime() - a.createdAt.getTime() ||
        a.kind.localeCompare(b.kind) ||
        a.id.localeCompare(b.id)
    )
    .slice(0, Math.max(0, limit));
}
