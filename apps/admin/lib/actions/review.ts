'use server';

import { prisma } from '@colina/db';
import type { ActionResult } from '../admin-action';
import { auditActor } from '../audit-actor';
import {
  buildChanges,
  CATEGORY_AUDIT_SPEC,
  MACHINE_AUDIT_SPEC,
  MAINTENANCE_CATEGORY_AUDIT_SPEC,
  SHOWCASE_AUDIT_SPEC,
} from '../audit-changes';
import { awaitingReviewWhere } from '../awaiting-review';
import {
  deleteCategoryInTransaction,
  deleteMachineInTransaction,
  deleteMaintenanceCategoryInTransaction,
  deleteMaintenanceShowcaseInTransaction,
} from '../entity-delete';
import { requirePermission } from '../permissions';
import { revalidateWebPaths } from '../revalidate-web';
import { z } from '../zod';

// Stage 5c: the owner's approve/reject actions for editor submissions.
//
// Every action:
//   1. re-checks `review:manage` (SUPER_ADMIN only),
//   2. validates the id shape before touching the database,
//   3. loads the row inside the write transaction with the shared
//      awaiting-review predicate, so a published/edited/deleted row is a
//      no-op rather than an IDOR or a stale overwrite,
//   4. writes its audit row in the same transaction, and
//   5. revalidates the public paths after commit.
const reviewIdSchema = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .regex(/^[A-Za-z0-9_-]+$/);

function parsedId(id: string): string | null {
  const parsed = reviewIdSchema.safeParse(id);
  return parsed.success ? parsed.data : null;
}

export async function approveMachine(
  id: string
): Promise<ActionResult<{ slug: string }>> {
  const session = await requirePermission('review:manage');
  if (!session) {
    return { ok: false, error: 'unauthorized' };
  }
  const validId = parsedId(id);
  if (!validId) {
    return { ok: false, error: 'not_found' };
  }

  try {
    const outcome = await prisma.$transaction(async (tx) => {
      const existing = await tx.machine.findFirst({
        where: { id: validId, ...awaitingReviewWhere },
        select: {
          id: true,
          nameEn: true,
          nameAr: true,
          slug: true,
          isPublished: true,
          category: { select: { slug: true } },
          relatedTo: { select: { slug: true } },
        },
      });
      if (!existing) {
        return { status: 'not_pending' as const };
      }

      const before = {
        ...existing,
        categorySlug: existing.category.slug,
      };
      const after = { ...before, isPublished: true };

      await tx.machine.update({
        where: { id: existing.id },
        data: { isPublished: true },
      });
      await tx.auditLog.create({
        data: {
          ...auditActor(session),
          action: 'MACHINE_APPROVE',
          entity: `Machine:${existing.slug}`,
          details: buildChanges(before, after, MACHINE_AUDIT_SPEC),
        },
      });

      return {
        status: 'ok' as const,
        slug: existing.slug,
        categorySlug: existing.category.slug,
        relatedSlugs: existing.relatedTo.map((row) => row.slug),
      };
    });

    if (outcome.status === 'not_pending') {
      return { ok: false, error: 'not_pending' };
    }

    revalidateWebPaths([
      '/',
      `/machines/${outcome.slug}`,
      `/categories/${outcome.categorySlug}`,
      ...outcome.relatedSlugs.map((slug) => `/machines/${slug}`),
    ]);
    return { ok: true, slug: outcome.slug };
  } catch (error) {
    console.error('[admin] approveMachine failed:', error);
    return { ok: false, error: 'server_error' };
  }
}

export async function approveCategory(
  id: string
): Promise<ActionResult<{ slug: string }>> {
  const session = await requirePermission('review:manage');
  if (!session) {
    return { ok: false, error: 'unauthorized' };
  }
  const validId = parsedId(id);
  if (!validId) {
    return { ok: false, error: 'not_found' };
  }

  try {
    const outcome = await prisma.$transaction(async (tx) => {
      const existing = await tx.machineCategory.findFirst({
        where: { id: validId, ...awaitingReviewWhere },
        select: {
          id: true,
          nameEn: true,
          nameAr: true,
          slug: true,
          isPublished: true,
        },
      });
      if (!existing) {
        return { status: 'not_pending' as const };
      }

      // Publishing a category can reveal every already-published machine in
      // it, so their public detail pages are revalidated too.
      const machines = await tx.machine.findMany({
        where: { categoryId: existing.id, isPublished: true },
        select: { slug: true },
      });
      const before = { ...existing };
      const after = { ...before, isPublished: true };

      await tx.machineCategory.update({
        where: { id: existing.id },
        data: { isPublished: true },
      });
      await tx.auditLog.create({
        data: {
          ...auditActor(session),
          action: 'CATEGORY_APPROVE',
          entity: `MachineCategory:${existing.slug}`,
          details: buildChanges(before, after, CATEGORY_AUDIT_SPEC),
        },
      });

      return {
        status: 'ok' as const,
        slug: existing.slug,
        machineSlugs: machines.map((row) => row.slug),
      };
    });

    if (outcome.status === 'not_pending') {
      return { ok: false, error: 'not_pending' };
    }

    revalidateWebPaths([
      '/',
      '/categories',
      `/categories/${outcome.slug}`,
      ...outcome.machineSlugs.map((slug) => `/machines/${slug}`),
    ]);
    return { ok: true, slug: outcome.slug };
  } catch (error) {
    console.error('[admin] approveCategory failed:', error);
    return { ok: false, error: 'server_error' };
  }
}

export async function rejectMachine(
  id: string
): Promise<ActionResult<{ slug: string }>> {
  const session = await requirePermission('review:manage');
  if (!session) {
    return { ok: false, error: 'unauthorized' };
  }
  const validId = parsedId(id);
  if (!validId) {
    return { ok: false, error: 'not_found' };
  }

  try {
    const deleted = await prisma.$transaction((tx) =>
      deleteMachineInTransaction(tx, validId, session, {
        requirePending: true,
        auditAction: 'MACHINE_REJECT',
      })
    );
    if (!deleted.ok) {
      return { ok: false, error: deleted.error };
    }

    revalidateWebPaths([
      '/',
      `/categories/${deleted.categorySlug}`,
      `/machines/${deleted.slug}`,
    ]);
    return { ok: true, slug: deleted.slug };
  } catch (error) {
    console.error('[admin] rejectMachine failed:', error);
    return { ok: false, error: 'server_error' };
  }
}

export async function rejectCategory(
  id: string
): Promise<ActionResult<{ slug: string }>> {
  const session = await requirePermission('review:manage');
  if (!session) {
    return { ok: false, error: 'unauthorized' };
  }
  const validId = parsedId(id);
  if (!validId) {
    return { ok: false, error: 'not_found' };
  }

  try {
    const deleted = await prisma.$transaction((tx) =>
      deleteCategoryInTransaction(tx, validId, session, {
        requirePending: true,
        auditAction: 'CATEGORY_REJECT',
      })
    );
    if (!deleted.ok) {
      return deleted.error === 'has_machines'
        ? {
            ok: false,
            error: deleted.error,
            machineCount: deleted.machineCount,
          }
        : { ok: false, error: deleted.error };
    }

    revalidateWebPaths(['/', '/categories', `/categories/${deleted.slug}`]);
    return { ok: true, slug: deleted.slug };
  } catch (error) {
    console.error('[admin] rejectCategory failed:', error);
    return { ok: false, error: 'server_error' };
  }
}


// ---------------------------------------------------------------------------
// Stage 7b: the same approve/reject flow for editor-submitted maintenance
// categories and maintenance machines (MaintenanceShowcase). They share the
// pending predicate, audit allowlists, delete helpers and revalidation hooks
// with the catalogue actions above.
// ---------------------------------------------------------------------------

function maintenanceShowcasePaths(
  categorySlug: string | null,
  id?: string
): string[] {
  const paths = ['/', '/maintenance'];
  if (categorySlug) {
    paths.push(`/maintenance/${categorySlug}`);
    if (id) {
      paths.push(`/maintenance/${categorySlug}/${id}`);
    }
  }
  return paths;
}

export async function approveMaintenanceCategory(
  id: string
): Promise<ActionResult<{ slug: string }>> {
  const session = await requirePermission('review:manage');
  if (!session) {
    return { ok: false, error: 'unauthorized' };
  }
  const validId = parsedId(id);
  if (!validId) {
    return { ok: false, error: 'not_found' };
  }

  try {
    const outcome = await prisma.$transaction(async (tx) => {
      const existing = await tx.maintenanceCategory.findFirst({
        where: { id: validId, ...awaitingReviewWhere },
        select: {
          id: true,
          nameEn: true,
          nameAr: true,
          slug: true,
          isPublished: true,
          items: {
            where: { isPublished: true },
            select: { id: true },
          },
        },
      });
      if (!existing) {
        return { status: 'not_pending' as const };
      }

      const before = {
        nameEn: existing.nameEn,
        nameAr: existing.nameAr,
        slug: existing.slug,
        isPublished: existing.isPublished,
      };
      const after = { ...before, isPublished: true };

      await tx.maintenanceCategory.update({
        where: { id: existing.id },
        data: { isPublished: true },
      });
      await tx.auditLog.create({
        data: {
          ...auditActor(session),
          action: 'MAINTENANCE_CATEGORY_APPROVE',
          entity: `MaintenanceCategory:${existing.slug}`,
          details: buildChanges(
            before,
            after,
            MAINTENANCE_CATEGORY_AUDIT_SPEC
          ),
        },
      });

      return {
        status: 'ok' as const,
        slug: existing.slug,
        showcaseIds: existing.items.map((item) => item.id),
      };
    });

    if (outcome.status === 'not_pending') {
      return { ok: false, error: 'not_pending' };
    }

    revalidateWebPaths([
      '/',
      '/maintenance',
      `/maintenance/${outcome.slug}`,
      ...outcome.showcaseIds.map(
        (showcaseId) => `/maintenance/${outcome.slug}/${showcaseId}`
      ),
    ]);
    return { ok: true, slug: outcome.slug };
  } catch (error) {
    console.error('[admin] approveMaintenanceCategory failed:', error);
    return { ok: false, error: 'server_error' };
  }
}

export async function approveMaintenanceShowcase(
  id: string
): Promise<ActionResult<{ id: string }>> {
  const session = await requirePermission('review:manage');
  if (!session) {
    return { ok: false, error: 'unauthorized' };
  }
  const validId = parsedId(id);
  if (!validId) {
    return { ok: false, error: 'not_found' };
  }

  try {
    const outcome = await prisma.$transaction(async (tx) => {
      const existing = await tx.maintenanceShowcase.findFirst({
        where: { id: validId, ...awaitingReviewWhere },
        select: {
          id: true,
          nameEn: true,
          nameAr: true,
          isPublished: true,
          category: { select: { slug: true } },
        },
      });
      if (!existing) {
        return { status: 'not_pending' as const };
      }

      const before = {
        nameEn: existing.nameEn,
        nameAr: existing.nameAr,
        isPublished: existing.isPublished,
      };
      const after = { ...before, isPublished: true };

      await tx.maintenanceShowcase.update({
        where: { id: existing.id },
        data: { isPublished: true },
      });
      await tx.auditLog.create({
        data: {
          ...auditActor(session),
          action: 'MAINTENANCE_SHOWCASE_APPROVE',
          entity: `MaintenanceShowcase:${existing.id}`,
          details: buildChanges(before, after, SHOWCASE_AUDIT_SPEC),
        },
      });

      return {
        status: 'ok' as const,
        id: existing.id,
        categorySlug: existing.category?.slug ?? null,
      };
    });

    if (outcome.status === 'not_pending') {
      return { ok: false, error: 'not_pending' };
    }

    revalidateWebPaths(
      maintenanceShowcasePaths(outcome.categorySlug, outcome.id)
    );
    return { ok: true, id: outcome.id };
  } catch (error) {
    console.error('[admin] approveMaintenanceShowcase failed:', error);
    return { ok: false, error: 'server_error' };
  }
}

export async function rejectMaintenanceShowcase(
  id: string
): Promise<ActionResult<{ id: string }>> {
  const session = await requirePermission('review:manage');
  if (!session) {
    return { ok: false, error: 'unauthorized' };
  }
  const validId = parsedId(id);
  if (!validId) {
    return { ok: false, error: 'not_found' };
  }

  try {
    const deleted = await prisma.$transaction((tx) =>
      deleteMaintenanceShowcaseInTransaction(tx, validId, session, {
        requirePending: true,
        auditAction: 'MAINTENANCE_SHOWCASE_REJECT',
      })
    );
    if (!deleted.ok) {
      return { ok: false, error: deleted.error };
    }

    revalidateWebPaths(
      maintenanceShowcasePaths(deleted.categorySlug, deleted.id)
    );
    return { ok: true, id: deleted.id };
  } catch (error) {
    console.error('[admin] rejectMaintenanceShowcase failed:', error);
    return { ok: false, error: 'server_error' };
  }
}

export async function rejectMaintenanceCategory(
  id: string
): Promise<ActionResult<{ slug: string }>> {
  const session = await requirePermission('review:manage');
  if (!session) {
    return { ok: false, error: 'unauthorized' };
  }
  const validId = parsedId(id);
  if (!validId) {
    return { ok: false, error: 'not_found' };
  }

  try {
    const deleted = await prisma.$transaction((tx) =>
      deleteMaintenanceCategoryInTransaction(tx, validId, session, {
        requirePending: true,
        auditAction: 'MAINTENANCE_CATEGORY_REJECT',
      })
    );
    if (!deleted.ok) {
      return deleted.error === 'has_items'
        ? {
            ok: false,
            error: deleted.error,
            itemCount: deleted.itemCount,
          }
        : { ok: false, error: deleted.error };
    }

    revalidateWebPaths([
      '/',
      '/maintenance',
      `/maintenance/${deleted.slug}`,
    ]);
    return { ok: true, slug: deleted.slug };
  } catch (error) {
    console.error('[admin] rejectMaintenanceCategory failed:', error);
    return { ok: false, error: 'server_error' };
  }
}
