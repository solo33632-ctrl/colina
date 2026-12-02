'use server';

import { revalidatePath } from 'next/cache';
import { prisma } from '@colina/db';
import { routing } from '@/i18n/routing';
import { auditActor } from '../audit-actor';
import type { ActionResult } from '../admin-action';
import { requirePermission } from '../permissions';
import { z } from '../zod';

// Stage 4f: the SUPER_ADMIN-only actions behind the Errors page. Every action
// re-checks the capability (the page gate is not the protection), writes one
// audit row in the same transaction as the change, and never puts an error's
// message, route or any visitor data into the audit payload.

const errorIdInput = z.object({
  id: z.string().trim().min(1).max(64),
});

function revalidateErrorViews() {
  for (const locale of routing.locales) {
    revalidatePath(`/${locale}/errors`);
    // The dashboard's unresolved-24h card reads the same table.
    revalidatePath(`/${locale}`);
  }
}

/** Marks one error resolved. */
export async function resolveError(input: {
  id: string;
}): Promise<ActionResult> {
  const session = await requirePermission('errors:manage');
  if (!session) {
    return { ok: false, error: 'unauthorized' };
  }

  const parsed = errorIdInput.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: 'invalid_input' };
  }

  try {
    const found = await prisma.$transaction(async (tx) => {
      const existing = await tx.errorLog.findUnique({
        where: { id: parsed.data.id },
        select: { id: true },
      });
      if (!existing) {
        return false;
      }

      await tx.errorLog.update({
        where: { id: existing.id },
        data: { resolved: true },
      });
      await tx.auditLog.create({
        data: {
          ...auditActor(session),
          action: 'ERROR_RESOLVE',
          entity: `ErrorLog:${existing.id}`,
        },
      });
      return true;
    });

    if (!found) {
      return { ok: false, error: 'not_found' };
    }
    revalidateErrorViews();
    return { ok: true };
  } catch {
    return { ok: false, error: 'server_error' };
  }
}

/** Reopens one resolved error. */
export async function reopenError(input: {
  id: string;
}): Promise<ActionResult> {
  const session = await requirePermission('errors:manage');
  if (!session) {
    return { ok: false, error: 'unauthorized' };
  }

  const parsed = errorIdInput.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: 'invalid_input' };
  }

  try {
    const found = await prisma.$transaction(async (tx) => {
      const existing = await tx.errorLog.findUnique({
        where: { id: parsed.data.id },
        select: { id: true },
      });
      if (!existing) {
        return false;
      }

      await tx.errorLog.update({
        where: { id: existing.id },
        data: { resolved: false },
      });
      await tx.auditLog.create({
        data: {
          ...auditActor(session),
          action: 'ERROR_REOPEN',
          entity: `ErrorLog:${existing.id}`,
        },
      });
      return true;
    });

    if (!found) {
      return { ok: false, error: 'not_found' };
    }
    revalidateErrorViews();
    return { ok: true };
  } catch {
    return { ok: false, error: 'server_error' };
  }
}

/** Deletes one error row. */
export async function deleteError(input: {
  id: string;
}): Promise<ActionResult> {
  const session = await requirePermission('errors:manage');
  if (!session) {
    return { ok: false, error: 'unauthorized' };
  }

  const parsed = errorIdInput.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: 'invalid_input' };
  }

  try {
    const found = await prisma.$transaction(async (tx) => {
      const existing = await tx.errorLog.findUnique({
        where: { id: parsed.data.id },
        select: { id: true },
      });
      if (!existing) {
        return false;
      }

      await tx.errorLog.delete({ where: { id: existing.id } });
      await tx.auditLog.create({
        data: {
          ...auditActor(session),
          action: 'ERROR_DELETE',
          entity: `ErrorLog:${existing.id}`,
        },
      });
      return true;
    });

    if (!found) {
      return { ok: false, error: 'not_found' };
    }
    revalidateErrorViews();
    return { ok: true };
  } catch {
    return { ok: false, error: 'server_error' };
  }
}

/** Deletes every resolved row, in one audited call. */
export async function clearResolvedErrors(): Promise<
  ActionResult<{ cleared: number }>
> {
  const session = await requirePermission('errors:manage');
  if (!session) {
    return { ok: false, error: 'unauthorized' };
  }

  try {
    const cleared = await prisma.$transaction(async (tx) => {
      const result = await tx.errorLog.deleteMany({
        where: { resolved: true },
      });
      await tx.auditLog.create({
        data: {
          ...auditActor(session),
          action: 'ERROR_CLEAR_RESOLVED',
          entity: 'ErrorLog:all',
          // Count only: no message, route or visitor data enters the log.
          details: { cleared: result.count },
        },
      });
      return result.count;
    });

    revalidateErrorViews();
    return { ok: true, cleared };
  } catch {
    return { ok: false, error: 'server_error' };
  }
}
