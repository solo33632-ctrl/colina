'use server';

import argon2 from 'argon2';
import { prisma } from '@colina/db';
import { getTranslations } from 'next-intl/server';
import { after } from 'next/server';
import type { AdminSession, ActionResult } from '../admin-action';
import { auditActor } from '../audit-actor';
import {
  ADMIN_USER_AUDIT_SPEC,
  buildChanges,
  buildSnapshot,
  IMAGE_REMOVAL_AUDIT_SPEC,
  type AuditDetails,
} from '../audit-changes';
import { adminDeleteBlock } from '../admin-users';
import {
  deleteCategoryInTransaction,
  deleteMachineInTransaction,
  deleteMaintenanceCategoryInTransaction,
  deleteMaintenanceShowcaseInTransaction,
  type Transaction,
} from '../entity-delete';
import { requirePermission } from '../permissions';
import { revalidateWebPaths } from '../revalidate-web';
import {
  adminUserCreateSchema,
  adminUserDeleteSchema,
  adminUserPasswordResetSchema,
  type UserContentPlan,
} from '../schemas';
import { adminUserMessages } from './validation-messages';

// Stage 4b: admin account management is SUPER_ADMIN-only (`users:manage`).
// The mutation surface is deliberately narrow: create EDITOR accounts, reset
// an EDITOR's password, delete an EDITOR. No action can create or promote a
// full admin, and no action can touch the acting account.

async function createSchema() {
  const t = await getTranslations('Users');
  return adminUserCreateSchema(adminUserMessages(t));
}

async function passwordResetSchema() {
  const t = await getTranslations('Users');
  return adminUserPasswordResetSchema({
    password: t('validation.password'),
  });
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: string }).code === 'P2002'
  );
}

function isMissingRow(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: string }).code === 'P2025'
  );
}

/** A reset has no field diff; the sentence only needs the target's email. */
function accountLabelDetails(email: string): AuditDetails {
  return {
    changes: [],
    label: { en: email, ar: email },
    search: email.toLowerCase(),
  };
}

export async function createEditor(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  const session = await requirePermission('users:manage');
  if (!session) {
    return { ok: false, error: 'unauthorized' };
  }

  const parsed = (await createSchema()).safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: 'validation_failed',
      issues: parsed.error.issues.map((issue) => ({
        field: issue.path.join('.'),
        message: issue.message,
      })),
    };
  }

  try {
    const created = await prisma.$transaction(async (tx) => {
      const row = await tx.adminUser.create({
        data: {
          // The only role this area can create. Never take a role from input.
          role: 'EDITOR',
          name: parsed.data.name,
          email: parsed.data.email,
          // Plaintext exists only in this request; only the hash is stored.
          passwordHash: await argon2.hash(parsed.data.password),
        },
        select: { id: true, name: true, email: true, role: true },
      });
      await tx.auditLog.create({
        data: {
          ...auditActor(session),
          action: 'USER_CREATE',
          entity: `AdminUser:${row.id}`,
          details: buildSnapshot(row, ADMIN_USER_AUDIT_SPEC),
        },
      });
      return row;
    });

    return { ok: true, id: created.id };
  } catch (error) {
    if (isUniqueViolation(error)) {
      return { ok: false, error: 'email_taken' };
    }
    console.error('[admin] createEditor failed:', error);
    return { ok: false, error: 'server_error' };
  }
}

export async function resetEditorPassword(
  input: unknown
): Promise<ActionResult> {
  const session = await requirePermission('users:manage');
  if (!session) {
    return { ok: false, error: 'unauthorized' };
  }

  const parsed = (await passwordResetSchema()).safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: 'validation_failed',
      issues: parsed.error.issues.map((issue) => ({
        field: issue.path.join('.'),
        message: issue.message,
      })),
    };
  }

  const target = await prisma.adminUser.findUnique({
    where: { id: parsed.data.id },
    select: { id: true, email: true, role: true },
  });
  if (!target) {
    return { ok: false, error: 'not_found' };
  }
  // The UI only offers editor rows; the server enforces the same boundary.
  if (target.role === 'SUPER_ADMIN') {
    return { ok: false, error: 'protected_account' };
  }

  const passwordHash = await argon2.hash(parsed.data.password);

  try {
    await prisma.$transaction(async (tx) => {
      // Bumping sessionVersion revokes every JWT issued with the old
      // credential; the verified-session check rejects them on next use.
      await tx.adminUser.update({
        where: { id: target.id },
        data: {
          passwordHash,
          passwordResetTokenHash: null,
          passwordResetTokenExpiresAt: null,
          sessionVersion: { increment: 1 },
        },
      });
      await tx.auditLog.create({
        data: {
          ...auditActor(session),
          action: 'USER_PASSWORD_RESET',
          entity: `AdminUser:${target.id}`,
          details: accountLabelDetails(target.email),
        },
      });
    });
    return { ok: true };
  } catch (error) {
    if (isMissingRow(error)) {
      return { ok: false, error: 'not_found' };
    }
    console.error('[admin] resetEditorPassword failed:', error);
    return { ok: false, error: 'server_error' };
  }
}

export type DeletedCategorySummary = {
  nameEn: string;
  nameAr: string;
};

export type DeleteAdminUserResult = {
  removedAuditRows: number;
  deletedMachines: number;
  deletedCategories: number;
  deletedMaintenanceShowcases: number;
  deletedMaintenanceCategories: number;
  /** Images unlinked from kept machines/categories (files are never removed). */
  removedImages: number;
  /** Categories kept because they still hold another owner's machines. */
  blockedCategories: DeletedCategorySummary[];
  /** Maintenance categories kept because they still hold another owner's items. */
  blockedMaintenanceCategories: DeletedCategorySummary[];
};

type ContentPlanErrorCode =
  | 'plan_changed'
  | 'category_has_kept_machines'
  | 'maintenance_category_has_kept_machines';

/** Aborts the deletion transaction with a result code the UI can explain. */
class ContentPlanError extends Error {
  readonly code: ContentPlanErrorCode;

  constructor(code: ContentPlanErrorCode) {
    super(code);
    this.name = 'ContentPlanError';
    this.code = code;
  }
}

function planHasChanges(plan: UserContentPlan | undefined): boolean {
  return Boolean(
    plan &&
      (plan.deleteMachineIds.length > 0 ||
        plan.deleteCategoryIds.length > 0 ||
        plan.deleteMaintenanceShowcaseIds.length > 0 ||
        plan.deleteMaintenanceCategoryIds.length > 0 ||
        plan.removeMachineImages.length > 0 ||
        plan.removeCategoryImages.length > 0)
  );
}

function imageCountAudit(
  row: { nameEn: string; nameAr: string },
  before: number,
  after: number
): AuditDetails {
  return buildChanges(
    { nameEn: row.nameEn, nameAr: row.nameAr, images: before },
    { nameEn: row.nameEn, nameAr: row.nameAr, images: after },
    IMAGE_REMOVAL_AUDIT_SPEC
  );
}

/**
 * Stages 5d's item-by-item plan. Everything is re-checked against the current
 * rows inside the caller's transaction before any write, so stale ids, rows
 * that changed owner and images that do not belong to the chosen machine all
 * abort the whole account deletion.
 */
async function applyUserContentPlan(
  tx: Transaction,
  options: {
    targetId: string;
    plan: UserContentPlan;
    session: AdminSession;
  }
): Promise<{
  publicPaths: string[];
  deletedMachines: number;
  deletedCategories: number;
  deletedMaintenanceShowcases: number;
  deletedMaintenanceCategories: number;
  removedImages: number;
}> {
  const { targetId, plan, session } = options;
  const deleteMachines = new Set(plan.deleteMachineIds);
  const deleteMaintenanceShowcases = new Set(
    plan.deleteMaintenanceShowcaseIds
  );

  const maintenanceShowcaseIds = [
    ...new Set(plan.deleteMaintenanceShowcaseIds),
  ];
  const maintenanceCategoryIds = [
    ...new Set(plan.deleteMaintenanceCategoryIds),
  ];

  const machineIds = [
    ...new Set([
      ...plan.deleteMachineIds,
      ...plan.removeMachineImages.map((group) => group.machineId),
    ]),
  ];
  const categoryIds = [
    ...new Set([...plan.deleteCategoryIds, ...plan.removeCategoryImages]),
  ];

  const machines =
    machineIds.length > 0
      ? await tx.machine.findMany({
          where: { id: { in: machineIds } },
          select: {
            id: true,
            nameEn: true,
            nameAr: true,
            slug: true,
            createdById: true,
            images: { select: { id: true } },
          },
        })
      : [];
  const categories =
    categoryIds.length > 0
      ? await tx.machineCategory.findMany({
          where: { id: { in: categoryIds } },
          select: {
            id: true,
            nameEn: true,
            nameAr: true,
            slug: true,
            createdById: true,
            image: true,
            machines: { select: { id: true } },
          },
        })
      : [];
  const maintenanceShowcases =
    maintenanceShowcaseIds.length > 0
      ? await tx.maintenanceShowcase.findMany({
          where: { id: { in: maintenanceShowcaseIds } },
          select: {
            id: true,
            nameEn: true,
            nameAr: true,
            createdById: true,
            categoryId: true,
          },
        })
      : [];
  const maintenanceCategories =
    maintenanceCategoryIds.length > 0
      ? await tx.maintenanceCategory.findMany({
          where: { id: { in: maintenanceCategoryIds } },
          select: {
            id: true,
            nameEn: true,
            nameAr: true,
            createdById: true,
            items: { select: { id: true } },
          },
        })
      : [];

  if (machines.length !== machineIds.length) {
    throw new ContentPlanError('plan_changed');
  }
  if (categories.length !== categoryIds.length) {
    throw new ContentPlanError('plan_changed');
  }
  if (maintenanceShowcases.length !== maintenanceShowcaseIds.length) {
    throw new ContentPlanError('plan_changed');
  }
  if (maintenanceCategories.length !== maintenanceCategoryIds.length) {
    throw new ContentPlanError('plan_changed');
  }
  if (machines.some((row) => row.createdById !== targetId)) {
    throw new ContentPlanError('plan_changed');
  }
  if (categories.some((row) => row.createdById !== targetId)) {
    throw new ContentPlanError('plan_changed');
  }
  if (maintenanceShowcases.some((row) => row.createdById !== targetId)) {
    throw new ContentPlanError('plan_changed');
  }
  if (maintenanceCategories.some((row) => row.createdById !== targetId)) {
    throw new ContentPlanError('plan_changed');
  }

  const machineById = new Map(machines.map((row) => [row.id, row]));
  const categoryById = new Map(categories.map((row) => [row.id, row]));

  for (const group of plan.removeMachineImages) {
    const machine = machineById.get(group.machineId);
    if (!machine) {
      throw new ContentPlanError('plan_changed');
    }
    const machineImageIds = new Set(machine.images.map((image) => image.id));
    if (group.imageIds.some((id) => !machineImageIds.has(id))) {
      throw new ContentPlanError('plan_changed');
    }
  }
  for (const categoryId of plan.removeCategoryImages) {
    const category = categoryById.get(categoryId);
    if (!category || category.image === null) {
      throw new ContentPlanError('plan_changed');
    }
  }
  for (const categoryId of plan.deleteCategoryIds) {
    const category = categoryById.get(categoryId);
    if (!category) {
      throw new ContentPlanError('plan_changed');
    }
    // Deleting a category is only allowed when every machine still inside it
    // is deleted in the same plan — kept machines and other owners' machines
    // both block it.
    if (category.machines.some((machine) => !deleteMachines.has(machine.id))) {
      throw new ContentPlanError('category_has_kept_machines');
    }
  }
  for (const category of maintenanceCategories) {
    // Same safety rule as the catalogue: a maintenance category can only go
    // when every maintenance machine inside it is selected for deletion too.
    if (
      category.items.some(
        (item) => !deleteMaintenanceShowcases.has(item.id)
      )
    ) {
      throw new ContentPlanError('maintenance_category_has_kept_machines');
    }
  }

  const publicPaths: string[] = [];
  let deletedMachines = 0;
  let deletedCategories = 0;
  let deletedMaintenanceShowcases = 0;
  let deletedMaintenanceCategories = 0;
  let removedImages = 0;

  // Unlink selected images from kept machines. The files stay in Cloudinary;
  // only the join rows go.
  for (const group of plan.removeMachineImages) {
    const machine = machineById.get(group.machineId);
    if (!machine) {
      throw new ContentPlanError('plan_changed');
    }
    const deleted = await tx.machineImage.deleteMany({
      where: { machineId: group.machineId, id: { in: group.imageIds } },
    });
    if (deleted.count !== group.imageIds.length) {
      throw new ContentPlanError('plan_changed');
    }
    removedImages += deleted.count;
    await tx.auditLog.create({
      data: {
        ...auditActor(session),
        action: 'MACHINE_IMAGE_REMOVE',
        entity: `Machine:${machine.slug}`,
        details: imageCountAudit(
          machine,
          machine.images.length,
          machine.images.length - deleted.count
        ),
      },
    });
    publicPaths.push('/', `/machines/${machine.slug}`);
  }

  // Unlink the single image from kept categories.
  for (const categoryId of plan.removeCategoryImages) {
    const category = categoryById.get(categoryId);
    if (!category) {
      throw new ContentPlanError('plan_changed');
    }
    const updated = await tx.machineCategory.updateMany({
      where: { id: categoryId, createdById: targetId, image: { not: null } },
      data: { image: null },
    });
    if (updated.count !== 1) {
      throw new ContentPlanError('plan_changed');
    }
    removedImages += 1;
    await tx.auditLog.create({
      data: {
        ...auditActor(session),
        action: 'CATEGORY_IMAGE_REMOVE',
        entity: `MachineCategory:${category.slug}`,
        details: imageCountAudit(category, 1, 0),
      },
    });
    publicPaths.push('/', '/categories', `/categories/${category.slug}`);
  }

  // Whole-item deletions reuse the shared helpers (ownership guard, FK rules,
  // MACHINE_DELETE / CATEGORY_DELETE audit snapshots).
  for (const machineId of plan.deleteMachineIds) {
    const deleted = await deleteMachineInTransaction(tx, machineId, session);
    if (!deleted.ok) {
      throw new ContentPlanError('plan_changed');
    }
    deletedMachines += 1;
    publicPaths.push(
      '/',
      `/categories/${deleted.categorySlug}`,
      `/machines/${deleted.slug}`
    );
  }
  for (const categoryId of plan.deleteCategoryIds) {
    const deleted = await deleteCategoryInTransaction(tx, categoryId, session);
    if (!deleted.ok) {
      throw new ContentPlanError(
        deleted.error === 'has_machines'
          ? 'category_has_kept_machines'
          : 'plan_changed'
      );
    }
    deletedCategories += 1;
    publicPaths.push('/', '/categories', `/categories/${deleted.slug}`);
  }

  // Maintenance deletions reuse the same guarded helpers. Showcases go first
  // because their category FK is Restrict; kept and foreign items both block
  // a category before any write.
  for (const showcaseId of plan.deleteMaintenanceShowcaseIds) {
    const deleted = await deleteMaintenanceShowcaseInTransaction(
      tx,
      showcaseId,
      session
    );
    if (!deleted.ok) {
      throw new ContentPlanError('plan_changed');
    }
    deletedMaintenanceShowcases += 1;
    publicPaths.push('/', '/maintenance');
    if (deleted.categorySlug) {
      publicPaths.push(
        `/maintenance/${deleted.categorySlug}`,
        `/maintenance/${deleted.categorySlug}/${deleted.id}`
      );
    }
  }
  for (const categoryId of plan.deleteMaintenanceCategoryIds) {
    const deleted = await deleteMaintenanceCategoryInTransaction(
      tx,
      categoryId,
      session
    );
    if (!deleted.ok) {
      throw new ContentPlanError(
        deleted.error === 'has_items'
          ? 'maintenance_category_has_kept_machines'
          : 'plan_changed'
      );
    }
    deletedMaintenanceCategories += 1;
    publicPaths.push('/', '/maintenance', `/maintenance/${deleted.slug}`);
  }

  return {
    publicPaths,
    deletedMachines,
    deletedCategories,
    deletedMaintenanceShowcases,
    deletedMaintenanceCategories,
    removedImages,
  };
}

export async function deleteAdminUser(
  input: unknown
): Promise<ActionResult<DeleteAdminUserResult>> {
  const session = await requirePermission('users:manage');
  if (!session) {
    return { ok: false, error: 'unauthorized' };
  }

  const parsed = adminUserDeleteSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: 'validation_failed' };
  }

  const target = await prisma.adminUser.findUnique({
    where: { id: parsed.data.id },
    select: { id: true, name: true, email: true, role: true },
  });
  if (!target) {
    return { ok: false, error: 'not_found' };
  }

  const superAdminCount =
    target.role === 'SUPER_ADMIN'
      ? await prisma.adminUser.count({ where: { role: 'SUPER_ADMIN' } })
      : 0;
  const block = adminDeleteBlock({
    actorId: session.user.id,
    targetId: target.id,
    targetRole: target.role,
    superAdminCount,
  });
  if (block) {
    return { ok: false, error: block };
  }

  const needsEmail =
    parsed.data.mode === 'account_and_audit' ||
    parsed.data.deleteContent ||
    planHasChanges(parsed.data.content);
  if (needsEmail && parsed.data.confirmEmail !== target.email) {
    return { ok: false, error: 'email_mismatch' };
  }

  try {
    const result = await prisma.$transaction(async (tx) => {
      // Re-read inside the transaction: the snapshot and the content counts
      // must describe the row that is actually deleted.
      const current = await tx.adminUser.findUnique({
        where: { id: target.id },
        select: { id: true, name: true, email: true, role: true },
      });
      if (!current) {
        return null;
      }

      let removedAuditRows = 0;
      if (parsed.data.mode === 'account_and_audit') {
        // The deleteMany result is the exact number removed, not a count that
        // could drift from the deletion it describes. Mode A removes none.
        const removed = await tx.auditLog.deleteMany({
          where: { adminUserId: current.id },
        });
        removedAuditRows = removed.count;
      }

      const publicPaths: string[] = [];
      let deletedMachines = 0;
      let deletedCategories = 0;
      let deletedMaintenanceShowcases = 0;
      let deletedMaintenanceCategories = 0;
      let removedImages = 0;
      const blockedCategories: DeletedCategorySummary[] = [];
      const blockedMaintenanceCategories: DeletedCategorySummary[] = [];

      if (parsed.data.content) {
        const applied = await applyUserContentPlan(tx, {
          targetId: current.id,
          plan: parsed.data.content,
          session,
        });
        publicPaths.push(...applied.publicPaths);
        deletedMachines = applied.deletedMachines;
        deletedCategories = applied.deletedCategories;
        deletedMaintenanceShowcases = applied.deletedMaintenanceShowcases;
        deletedMaintenanceCategories = applied.deletedMaintenanceCategories;
        removedImages = applied.removedImages;
      } else if (parsed.data.deleteContent) {
        // Stage 4b compatibility branch for callers that still send the
        // original all-or-nothing checkbox.
        // Machines first: a category can only be deleted once its machines
        // are gone, and the normal has-machines rule still protects any row
        // holding someone else's machine.
        const machines = await tx.machine.findMany({
          where: { createdById: current.id },
          select: { id: true },
        });
        for (const machine of machines) {
          const deleted = await deleteMachineInTransaction(
            tx,
            machine.id,
            session
          );
          if (deleted.ok) {
            deletedMachines += 1;
            publicPaths.push(
              '/',
              `/categories/${deleted.categorySlug}`,
              `/machines/${deleted.slug}`
            );
          }
        }

        const categories = await tx.machineCategory.findMany({
          where: { createdById: current.id },
          select: { id: true, nameAr: true, nameEn: true },
        });
        for (const category of categories) {
          const deleted = await deleteCategoryInTransaction(
            tx,
            category.id,
            session
          );
          if (deleted.ok) {
            deletedCategories += 1;
            publicPaths.push('/', '/categories', `/categories/${deleted.slug}`);
          } else if (deleted.error === 'has_machines') {
            blockedCategories.push({
              nameEn: category.nameEn,
              nameAr: category.nameAr,
            });
          }
        }

        // Maintenance content follows the same order: showcases before the
        // categories that hold them, and a blocked category is reported
        // instead of aborting the account deletion.
        const maintenanceShowcases = await tx.maintenanceShowcase.findMany({
          where: { createdById: current.id },
          select: { id: true },
        });
        for (const showcase of maintenanceShowcases) {
          const deleted = await deleteMaintenanceShowcaseInTransaction(
            tx,
            showcase.id,
            session
          );
          if (deleted.ok) {
            deletedMaintenanceShowcases += 1;
            publicPaths.push('/', '/maintenance');
            if (deleted.categorySlug) {
              publicPaths.push(
                `/maintenance/${deleted.categorySlug}`,
                `/maintenance/${deleted.categorySlug}/${deleted.id}`
              );
            }
          }
        }

        const maintenanceCategories = await tx.maintenanceCategory.findMany({
          where: { createdById: current.id },
          select: { id: true, nameEn: true, nameAr: true },
        });
        for (const category of maintenanceCategories) {
          const deleted = await deleteMaintenanceCategoryInTransaction(
            tx,
            category.id,
            session
          );
          if (deleted.ok) {
            deletedMaintenanceCategories += 1;
            publicPaths.push(
              '/',
              '/maintenance',
              `/maintenance/${deleted.slug}`
            );
          } else if (deleted.error === 'has_items') {
            blockedMaintenanceCategories.push({
              nameEn: category.nameEn,
              nameAr: category.nameAr,
            });
          }
        }
      }

      // The account goes last: every FK that points at it is either already
      // handled (content) or set to NULL by the schema (createdById, audit).
      await tx.adminUser.delete({ where: { id: current.id } });

      await tx.auditLog.create({
        data: {
          ...auditActor(session),
          action: 'USER_DELETE',
          entity: `AdminUser:${current.id}`,
          details: buildSnapshot(
            {
              name: current.name,
              email: current.email,
              mode: parsed.data.mode,
              auditRows: removedAuditRows,
              machines: deletedMachines,
              categories: deletedCategories,
              maintenanceMachines: deletedMaintenanceShowcases,
              maintenanceCategories: deletedMaintenanceCategories,
              images: removedImages,
            },
            ADMIN_USER_AUDIT_SPEC,
            'delete'
          ),
        },
      });

      return {
        removedAuditRows,
        deletedMachines,
        deletedCategories,
        deletedMaintenanceShowcases,
        deletedMaintenanceCategories,
        removedImages,
        blockedCategories,
        blockedMaintenanceCategories,
        publicPaths,
      };
    });

    if (!result) {
      return { ok: false, error: 'not_found' };
    }

    if (result.publicPaths.length > 0) {
      // The result dialog lives inside the deleted account's table row, so a
      // client refresh before the admin reads it would unmount the counts and
      // the kept-category list. Revalidating after the response keeps the
      // public pages fresh without refreshing the users page mid-result.
      after(() => revalidateWebPaths([...new Set(result.publicPaths)]));
    }

    return {
      ok: true,
      removedAuditRows: result.removedAuditRows,
      deletedMachines: result.deletedMachines,
      deletedCategories: result.deletedCategories,
      deletedMaintenanceShowcases: result.deletedMaintenanceShowcases,
      deletedMaintenanceCategories: result.deletedMaintenanceCategories,
      removedImages: result.removedImages,
      blockedCategories: result.blockedCategories,
      blockedMaintenanceCategories: result.blockedMaintenanceCategories,
    };
  } catch (error) {
    if (error instanceof ContentPlanError) {
      return { ok: false, error: error.code };
    }
    if (isMissingRow(error)) {
      return { ok: false, error: 'not_found' };
    }
    console.error('[admin] deleteAdminUser failed:', error);
    return { ok: false, error: 'server_error' };
  }
}
