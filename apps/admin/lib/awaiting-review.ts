import { prisma } from '@colina/db';

// Stage 5c: the one definition of "awaiting review".
//
// Stage 4e added the same filter inline to the machines and categories lists:
// an unpublished row whose creator is an EDITOR (a super admin's own draft is
// not a submission). The Review queue, its counters and the review actions all
// need exactly that set, so it lives here once and every caller imports it.
//
// `awaitingReviewWhere` is the SQL shape; `isAwaitingReview` is the in-memory
// predicate used after a row has been loaded inside an action's transaction.
// Both read the same source values so they cannot drift apart.
const PENDING_REVIEW = {
  isPublished: false,
  editorRole: 'EDITOR',
} as const;

/** Value of the existing `?status=` filter on the machines/categories lists. */
export const AWAITING_REVIEW = 'awaiting-review';

/** Prisma filter for the pending-review set on machines or categories. */
export const awaitingReviewWhere = {
  isPublished: PENDING_REVIEW.isPublished,
  createdBy: { role: PENDING_REVIEW.editorRole },
};

export type AwaitingReviewRow = {
  isPublished: boolean;
  createdBy: { role: string } | null;
};

/** Whether a loaded row belongs to the pending-review set. */
export function isAwaitingReview(row: AwaitingReviewRow): boolean {
  return (
    row.isPublished === PENDING_REVIEW.isPublished &&
    row.createdBy?.role === PENDING_REVIEW.editorRole
  );
}

export type AwaitingReviewCounts = {
  machines: number;
  categories: number;
  maintenanceCategories: number;
  maintenanceShowcases: number;
  total: number;
};

/**
 * Pending counts for the sidebar badge, dashboard card and Review tabs.
 *
 * Four `count` queries and no rows: the shell is dynamic because the session
 * comes from a cookie, so this stays cheap on every admin request. All four
 * use the same `awaitingReviewWhere` predicate, so the counts can never drift
 * from the queues or the pending-only review actions.
 */
export async function countAwaitingReview(): Promise<AwaitingReviewCounts> {
  const [machines, categories, maintenanceCategories, maintenanceShowcases] =
    await Promise.all([
      prisma.machine.count({ where: awaitingReviewWhere }),
      prisma.machineCategory.count({ where: awaitingReviewWhere }),
      prisma.maintenanceCategory.count({ where: awaitingReviewWhere }),
      prisma.maintenanceShowcase.count({ where: awaitingReviewWhere }),
    ]);
  return {
    machines,
    categories,
    maintenanceCategories,
    maintenanceShowcases,
    total:
      machines + categories + maintenanceCategories + maintenanceShowcases,
  };
}
