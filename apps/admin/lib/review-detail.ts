import { prisma } from '@colina/db';

// Stage 5c: "who last edited it" for the review detail pages.
//
// The schema records the creator (`createdBy`) but has no `updatedBy` column,
// and this stage may not add one. Every update action already writes an audit
// row with the actor snapshots, so the newest machine/category update for the
// entity string is the authoritative editor. `actorName`/`actorEmail` keep the
// row readable if the account is later deleted.
export type ReviewLastEdit = {
  name: string | null;
  email: string | null;
  at: Date;
};

export type ReviewEditAction =
  | 'MACHINE_UPDATE'
  | 'CATEGORY_UPDATE'
  | 'MAINTENANCE_CATEGORY_UPDATE'
  | 'MAINTENANCE_SHOWCASE_UPDATE';

export async function loadLastReviewEdit(
  entity: string,
  action: ReviewEditAction
): Promise<ReviewLastEdit | null> {
  const row = await prisma.auditLog.findFirst({
    where: { entity, action },
    orderBy: { createdAt: 'desc' },
    select: {
      createdAt: true,
      actorName: true,
      actorEmail: true,
      adminUser: { select: { name: true, email: true } },
    },
  });
  if (!row) {
    return null;
  }
  return {
    name: row.adminUser?.name ?? row.actorName,
    email: row.adminUser?.email ?? row.actorEmail,
    at: row.createdAt,
  };
}
