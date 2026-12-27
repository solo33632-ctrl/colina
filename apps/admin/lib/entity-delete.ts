import type { Prisma } from '@colina/db';
import type { AdminSession } from './admin-action';
import {
  buildSnapshot,
  CATEGORY_AUDIT_SPEC,
  MACHINE_AUDIT_SPEC,
  MAINTENANCE_CATEGORY_AUDIT_SPEC,
  SHOWCASE_AUDIT_SPEC,
} from './audit-changes';
import { auditActor } from './audit-actor';
import { isAwaitingReview } from './awaiting-review';
import { canModifyEntity, canModifyOwnedDraft } from './permissions';

/**
 * The machine/category delete operations, extracted so Stage 4b's account
 * deletion reuses exactly the rules the ordinary delete buttons use — the
 * same ownership check, cascade behavior, `has_machines` block, snapshot and
 * audit row — inside its own single transaction.
 *
 * Callers own the transaction and the post-commit revalidation.
 */
export type Transaction = Prisma.TransactionClient;

export type DeleteMachineOutcome =
  | { ok: true; slug: string; categorySlug: string }
  | { ok: false; error: 'not_found' }
  | { ok: false; error: 'not_pending' };

export type DeleteMachineOptions = {
  /** Stage 5c: reject only succeeds while the row is still awaiting review. */
  requirePending?: boolean;
  /** Stage 5c: the audit code a review rejection writes. */
  auditAction?: 'MACHINE_DELETE' | 'MACHINE_REJECT';
};

export async function deleteMachineInTransaction(
  tx: Transaction,
  id: string,
  session: AdminSession,
  options: DeleteMachineOptions = {}
): Promise<DeleteMachineOutcome> {
  const existing = await tx.machine.findUnique({
    where: { id },
    select: {
      createdById: true,
      isPublished: true,
      nameAr: true,
      nameEn: true,
      slug: true,
      createdBy: { select: { role: true } },
      category: { select: { slug: true } },
    },
  });
  if (!existing) {
    return { ok: false, error: 'not_found' };
  }
  // A review rejection must never delete a row that stopped being pending
  // between the page render and the confirm click (published, edited by a
  // full admin, or otherwise no longer an editor submission).
  if (options.requirePending && !isAwaitingReview(existing)) {
    return { ok: false, error: 'not_pending' };
  }
  // A guessed id must behave exactly like a missing row. EDITOR only modifies
  // machines it created; null creator means full-admin only.
  if (!canModifyEntity(session, existing)) {
    return { ok: false, error: 'not_found' };
  }

  // Images (Cascade) and related-machine join rows go with it — no manual
  // cleanup needed.
  await tx.machine.delete({ where: { id } });
  await tx.auditLog.create({
    data: {
      ...auditActor(session),
      action: options.auditAction ?? 'MACHINE_DELETE',
      entity: `Machine:${existing.slug}`,
      details: buildSnapshot(existing, MACHINE_AUDIT_SPEC, 'delete'),
    },
  });
  return {
    ok: true,
    slug: existing.slug,
    categorySlug: existing.category.slug,
  };
}

export type DeleteCategoryOutcome =
  | { ok: true; slug: string }
  | { ok: false; error: 'not_found' }
  | { ok: false; error: 'not_pending' }
  | { ok: false; error: 'has_machines'; machineCount: number };

export type DeleteCategoryOptions = {
  /** Stage 5c: reject only succeeds while the row is still awaiting review. */
  requirePending?: boolean;
  /** Stage 5c: the audit code a review rejection writes. */
  auditAction?: 'CATEGORY_DELETE' | 'CATEGORY_REJECT';
};

export async function deleteCategoryInTransaction(
  tx: Transaction,
  id: string,
  session: AdminSession,
  options: DeleteCategoryOptions = {}
): Promise<DeleteCategoryOutcome> {
  const existing = await tx.machineCategory.findUnique({
    where: { id },
    include: {
      _count: { select: { machines: true } },
      createdBy: { select: { role: true } },
    },
  });
  if (!existing) {
    return { ok: false, error: 'not_found' };
  }
  if (options.requirePending && !isAwaitingReview(existing)) {
    return { ok: false, error: 'not_pending' };
  }
  // Ownership of the category is a separate question from the machines it
  // holds: an editor may only delete a category it created, and even then the
  // existing "no machines" rule below still applies (the FK is Restrict).
  if (!canModifyEntity(session, existing)) {
    return { ok: false, error: 'not_found' };
  }
  if (existing._count.machines > 0) {
    return {
      ok: false,
      error: 'has_machines',
      machineCount: existing._count.machines,
    };
  }

  await tx.machineCategory.delete({ where: { id } });
  await tx.auditLog.create({
    data: {
      ...auditActor(session),
      action: options.auditAction ?? 'CATEGORY_DELETE',
      entity: `MachineCategory:${existing.slug}`,
      details: buildSnapshot(existing, CATEGORY_AUDIT_SPEC, 'delete'),
    },
  });
  return { ok: true, slug: existing.slug };
}

// ---------------------------------------------------------------------------
// Stage 7b: maintenance category / showcase delete helpers.
//
// Same shape as the catalogue helpers above, reused by the ordinary delete
// actions, the Review queue reject actions and the delete-editor content plan.
// Maintenance rows have a stricter editor rule: an EDITOR may delete only a
// row it created while it is still unpublished. A published own row looks
// exactly like a foreign/missing row (`not_found`).
// ---------------------------------------------------------------------------

export type DeleteMaintenanceShowcaseOutcome =
  | {
      ok: true;
      id: string;
      categorySlug: string | null;
    }
  | { ok: false; error: 'not_found' }
  | { ok: false; error: 'not_pending' };

export type DeleteMaintenanceShowcaseOptions = {
  /** Review rejection only succeeds while the row is still pending. */
  requirePending?: boolean;
  auditAction?:
    | 'MAINTENANCE_SHOWCASE_DELETE'
    | 'MAINTENANCE_SHOWCASE_REJECT';
};

export async function deleteMaintenanceShowcaseInTransaction(
  tx: Transaction,
  id: string,
  session: AdminSession,
  options: DeleteMaintenanceShowcaseOptions = {}
): Promise<DeleteMaintenanceShowcaseOutcome> {
  const existing = await tx.maintenanceShowcase.findUnique({
    where: { id },
    select: {
      id: true,
      nameEn: true,
      nameAr: true,
      categoryId: true,
      category: { select: { nameEn: true, slug: true } },
      descriptionEn: true,
      descriptionAr: true,
      beforeImageUrl: true,
      afterImageUrl: true,
      createdById: true,
      isPublished: true,
      createdBy: { select: { role: true } },
    },
  });
  if (!existing) {
    return { ok: false, error: 'not_found' };
  }
  if (options.requirePending && !isAwaitingReview(existing)) {
    return { ok: false, error: 'not_pending' };
  }
  if (!canModifyOwnedDraft(session, existing)) {
    return { ok: false, error: 'not_found' };
  }

  await tx.maintenanceShowcase.delete({ where: { id } });
  await tx.auditLog.create({
    data: {
      ...auditActor(session),
      action: options.auditAction ?? 'MAINTENANCE_SHOWCASE_DELETE',
      entity: `MaintenanceShowcase:${id}`,
      details: buildSnapshot(
        {
          ...existing,
          category: existing.category?.nameEn ?? existing.categoryId ?? null,
        },
        SHOWCASE_AUDIT_SPEC,
        'delete'
      ),
    },
  });
  return {
    ok: true,
    id: existing.id,
    categorySlug: existing.category?.slug ?? null,
  };
}

export type DeleteMaintenanceCategoryOutcome =
  | { ok: true; slug: string; showcaseIds: string[] }
  | { ok: false; error: 'not_found' }
  | { ok: false; error: 'not_pending' }
  | { ok: false; error: 'has_items'; itemCount: number };

export type DeleteMaintenanceCategoryOptions = {
  /** Review rejection only succeeds while the row is still pending. */
  requirePending?: boolean;
  auditAction?:
    | 'MAINTENANCE_CATEGORY_DELETE'
    | 'MAINTENANCE_CATEGORY_REJECT';
};

export async function deleteMaintenanceCategoryInTransaction(
  tx: Transaction,
  id: string,
  session: AdminSession,
  options: DeleteMaintenanceCategoryOptions = {}
): Promise<DeleteMaintenanceCategoryOutcome> {
  const existing = await tx.maintenanceCategory.findUnique({
    where: { id },
    select: {
      id: true,
      nameEn: true,
      nameAr: true,
      slug: true,
      descriptionEn: true,
      descriptionAr: true,
      imageUrl: true,
      sortOrder: true,
      createdById: true,
      isPublished: true,
      createdBy: { select: { role: true } },
      _count: { select: { items: true } },
      items: { select: { id: true } },
    },
  });
  if (!existing) {
    return { ok: false, error: 'not_found' };
  }
  if (options.requirePending && !isAwaitingReview(existing)) {
    return { ok: false, error: 'not_pending' };
  }
  if (!canModifyOwnedDraft(session, existing)) {
    return { ok: false, error: 'not_found' };
  }
  if (existing._count.items > 0) {
    return {
      ok: false,
      error: 'has_items',
      itemCount: existing._count.items,
    };
  }

  await tx.maintenanceCategory.delete({ where: { id } });
  await tx.auditLog.create({
    data: {
      ...auditActor(session),
      action: options.auditAction ?? 'MAINTENANCE_CATEGORY_DELETE',
      entity: `MaintenanceCategory:${existing.slug}`,
      details: buildSnapshot(existing, MAINTENANCE_CATEGORY_AUDIT_SPEC, 'delete'),
    },
  });
  return {
    ok: true,
    slug: existing.slug,
    showcaseIds: existing.items.map((item) => item.id),
  };
}
