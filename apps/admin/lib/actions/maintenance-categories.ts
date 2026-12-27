'use server';

import { prisma } from '@colina/db';
import { getTranslations } from 'next-intl/server';
import type { ActionResult } from '../admin-action';
import {
  canModifyOwnedDraft,
  requirePermission,
} from '../permissions';
import { maintenanceCategoryMessages } from './validation-messages';
import { revalidateWebPaths } from '../revalidate-web';
import { maintenanceCategoryInputSchema } from '../schemas';
import { mediaFieldIssues } from '../media-url';
import {
  MAINTENANCE_CATEGORY_AUDIT_SPEC,
  buildChanges,
  buildSnapshot,
} from '../audit-changes';
import { auditActor } from '../audit-actor';
import { deleteMaintenanceCategoryInTransaction } from '../entity-delete';

// The before-row is loaded with the same explicit allowlist the diff helper
// reads, inside the write transaction. Ownership/publication fields are
// selected only for the Stage 7b permission guard; they are not audit fields.
const MAINTENANCE_CATEGORY_AUDIT_SELECT = {
  nameEn: true,
  nameAr: true,
  slug: true,
  descriptionEn: true,
  descriptionAr: true,
  imageUrl: true,
  sortOrder: true,
  isPublished: true,
  createdById: true,
  items: { select: { id: true } },
} as const;

// Validation messages come from the message files, in the admin's current
// language (see `validation-messages.ts`).
async function parse(input: unknown) {
  const t = await getTranslations('MaintenanceCategories');
  const messages = maintenanceCategoryMessages(t);
  return {
    parsed: maintenanceCategoryInputSchema(messages).safeParse(input),
    messages,
  };
}

// Prisma optional text columns accept undefined (skip); an empty form string
// means "cleared", which is stored as NULL rather than "".
function emptyToNull(value: string | undefined): string | null | undefined {
  if (value === undefined) {
    return undefined;
  }
  return value.trim() === '' ? null : value;
}

export async function createMaintenanceCategory(
  input: unknown
): Promise<ActionResult<{ slug: string }>> {
  const session = await requirePermission('maintenance-categories:write');
  if (!session) {
    return { ok: false, error: 'unauthorized' };
  }

  const { parsed, messages } = await parse(input);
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

  const mediaIssues = mediaFieldIssues([
    {
      field: 'imageUrl',
      value: parsed.data.imageUrl,
      optional: true,
      message: messages.imageUrl,
    },
  ]);
  if (mediaIssues.length > 0) {
    return { ok: false, error: 'validation_failed', issues: mediaIssues };
  }

  try {
    const created = await prisma.$transaction(async (tx) => {
      const row = await tx.maintenanceCategory.create({
        data: {
          nameAr: parsed.data.nameAr,
          nameEn: parsed.data.nameEn,
          slug: parsed.data.slug,
          createdById: session.user.id,
          descriptionAr: emptyToNull(parsed.data.descriptionAr) ?? null,
          descriptionEn: emptyToNull(parsed.data.descriptionEn) ?? null,
          imageUrl: parsed.data.imageUrl || null,
          sortOrder: parsed.data.sortOrder,
          // Stage 7b: an editor's new category is always a draft; a full admin
          // keeps the form's switch (default publish, exactly as before).
          isPublished:
            session.user.role === 'EDITOR'
              ? false
              : (parsed.data.isPublished ?? true),
        },
      });
      await tx.auditLog.create({
        data: {
          ...auditActor(session),
          action: 'MAINTENANCE_CATEGORY_CREATE',
          entity: `MaintenanceCategory:${row.slug}`,
          details: buildSnapshot(row, MAINTENANCE_CATEGORY_AUDIT_SPEC),
        },
      });
      return row;
    });

    // Affected public pages: home showcase + the future maintenance listing
    // and this line's detail page (both locales).
    revalidateWebPaths(['/', '/maintenance', `/maintenance/${created.slug}`]);
    return { ok: true, slug: created.slug };
  } catch (error) {
    // Unique slug race (or any pre-check gap): same friendly code.
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error as { code?: string }).code === 'P2002'
    ) {
      return { ok: false, error: 'slug_taken' };
    }
    console.error('[admin] createMaintenanceCategory failed:', error);
    return { ok: false, error: 'server_error' };
  }
}

export async function updateMaintenanceCategory(
  id: string,
  input: unknown
): Promise<ActionResult<{ slug: string }>> {
  const session = await requirePermission('maintenance-categories:write');
  if (!session) {
    return { ok: false, error: 'unauthorized' };
  }

  const { parsed, messages } = await parse(input);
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
    const outcome = await prisma.$transaction(async (tx) => {
      const existing = await tx.maintenanceCategory.findUnique({
        where: { id },
        select: MAINTENANCE_CATEGORY_AUDIT_SELECT,
      });
      if (!existing) {
        return { status: 'not_found' as const };
      }
      // Stage 7b: an editor may edit only its own still-unpublished draft.
      // A published own row or someone else's row is indistinguishable from
      // a missing row, the same generic result the catalogue returns.
      if (!canModifyOwnedDraft(session, existing)) {
        return { status: 'not_found' as const };
      }

      // Stage 4c: an exact stored cover stays saveable; a new or changed
      // cover must be on the configured Cloudinary cloud.
      const mediaIssues = mediaFieldIssues([
        {
          field: 'imageUrl',
          value: parsed.data.imageUrl,
          optional: true,
          message: messages.imageUrl,
          unchanged: existing.imageUrl,
        },
      ]);
      if (mediaIssues.length > 0) {
        return {
          status: 'validation_failed' as const,
          issues: mediaIssues,
        };
      }

      const row = await tx.maintenanceCategory.update({
        where: { id },
        data: {
          nameAr: parsed.data.nameAr,
          nameEn: parsed.data.nameEn,
          slug: parsed.data.slug,
          descriptionAr: emptyToNull(parsed.data.descriptionAr) ?? null,
          descriptionEn: emptyToNull(parsed.data.descriptionEn) ?? null,
          imageUrl: parsed.data.imageUrl || null,
          sortOrder: parsed.data.sortOrder,
          // Editors can never change publication state: their own row is
          // already a draft and stays one. The full admin keeps the switch,
          // or the current value when a non-form caller omits it.
          isPublished:
            session.user.role === 'EDITOR'
              ? false
              : (parsed.data.isPublished ?? existing.isPublished),
        },
        select: MAINTENANCE_CATEGORY_AUDIT_SELECT,
      });
      await tx.auditLog.create({
        data: {
          ...auditActor(session),
          action: 'MAINTENANCE_CATEGORY_UPDATE',
          entity: `MaintenanceCategory:${row.slug}`,
          details: buildChanges(existing, row, MAINTENANCE_CATEGORY_AUDIT_SPEC),
        },
      });
      return {
        status: 'ok' as const,
        row,
        previousSlug: existing.slug,
        previousItemIds: existing.items.map((item) => item.id),
      };
    });
    if (outcome.status === 'not_found') {
      return { ok: false, error: 'not_found' };
    }
    if (outcome.status === 'validation_failed') {
      return {
        ok: false,
        error: 'validation_failed',
        issues: outcome.issues,
      };
    }

    // Both the old and the new detail path when the slug changed, plus every
    // showcase detail page under the line (a publication change on the
    // category reveals or hides all of them at once).
    const { row: updatedRow, previousSlug, previousItemIds } = outcome;
    const itemIds = updatedRow.items.map((item) => item.id);
    const detailPaths =
      previousSlug === updatedRow.slug
        ? [`/maintenance/${updatedRow.slug}`]
        : [`/maintenance/${previousSlug}`, `/maintenance/${updatedRow.slug}`];
    const showcasePaths =
      previousSlug === updatedRow.slug
        ? itemIds.map((itemId) => `/maintenance/${updatedRow.slug}/${itemId}`)
        : [
            ...previousItemIds.map(
              (itemId) => `/maintenance/${previousSlug}/${itemId}`
            ),
            ...itemIds.map(
              (itemId) => `/maintenance/${updatedRow.slug}/${itemId}`
            ),
          ];
    revalidateWebPaths([
      '/',
      '/maintenance',
      ...detailPaths,
      ...showcasePaths,
    ]);
    return { ok: true, slug: updatedRow.slug };
  } catch (error) {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error as { code?: string }).code === 'P2002'
    ) {
      return { ok: false, error: 'slug_taken' };
    }
    console.error('[admin] updateMaintenanceCategory failed:', error);
    return { ok: false, error: 'server_error' };
  }
}

export async function deleteMaintenanceCategory(
  id: string
): Promise<ActionResult<{ itemCount?: number }>> {
  const session = await requirePermission('maintenance-categories:write');
  if (!session) {
    return { ok: false, error: 'unauthorized' };
  }

  try {
    const deleted = await prisma.$transaction((tx) =>
      deleteMaintenanceCategoryInTransaction(tx, id, session)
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

    revalidateWebPaths(['/', '/maintenance', `/maintenance/${deleted.slug}`]);
    return { ok: true };
  } catch (error) {
    // ...with the schema's onDelete: Restrict as the race-proof backstop:
    // an item created between the check and the delete lands here.
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error as { code?: string }).code === 'P2003'
    ) {
      return { ok: false, error: 'has_items' };
    }
    console.error('[admin] deleteMaintenanceCategory failed:', error);
    return { ok: false, error: 'server_error' };
  }
}
