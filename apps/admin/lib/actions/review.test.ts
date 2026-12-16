import { beforeEach, describe, expect, it, vi } from 'vitest';
import { prisma } from '@colina/db';
import { requireAdmin } from '../admin-action';
import { revalidateWebPaths } from '../revalidate-web';
import {
  approveCategory,
  approveMachine,
  rejectCategory,
  rejectMachine,
} from './review';

vi.mock('@colina/db', () => {
  const txMachine = {
    findFirst: vi.fn(),
    findUnique: vi.fn(),
    findMany: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  };
  const txCategory = {
    findFirst: vi.fn(),
    findUnique: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  };
  const txAuditLog = {
    create: vi.fn(),
  };
  const prisma = {
    $transaction: vi.fn((callback: (tx: unknown) => Promise<unknown>) =>
      callback({
        machine: txMachine,
        machineCategory: txCategory,
        auditLog: txAuditLog,
      })
    ),
  };
  (prisma as Record<string, unknown>).txMachine = txMachine;
  (prisma as Record<string, unknown>).txCategory = txCategory;
  (prisma as Record<string, unknown>).txAuditLog = txAuditLog;
  return { prisma };
});

vi.mock('../admin-action', () => ({
  requireAdmin: vi.fn(),
}));

vi.mock('../revalidate-web', () => ({
  revalidateWebPaths: vi.fn(),
}));

const ADMIN = {
  user: {
    id: 'admin-1',
    email: 'admin@example.com',
    name: 'Owner',
    role: 'SUPER_ADMIN' as const,
  },
};

const EDITOR = {
  user: {
    id: 'editor-1',
    email: 'editor@example.com',
    name: 'Editor',
    role: 'EDITOR' as const,
  },
};

const PENDING_MACHINE = {
  id: 'machine-1',
  nameEn: 'Pending machine',
  nameAr: 'آلة معلّقة',
  slug: 'pending-machine',
  isPublished: false,
  createdById: EDITOR.user.id,
  createdBy: { role: 'EDITOR' },
  category: { slug: 'parent-category' },
  relatedTo: [{ slug: 'related-machine' }],
};

const PENDING_CATEGORY = {
  id: 'category-1',
  nameEn: 'Pending category',
  nameAr: 'فئة معلّقة',
  slug: 'pending-category',
  isPublished: false,
  createdById: EDITOR.user.id,
  createdBy: { role: 'EDITOR' },
  _count: { machines: 0 },
};

const doubles = () => {
  const mock = prisma as unknown as Record<string, unknown>;
  return {
    machine: mock.txMachine as Record<string, ReturnType<typeof vi.fn>>,
    category: mock.txCategory as Record<string, ReturnType<typeof vi.fn>>,
    auditLog: mock.txAuditLog as Record<string, ReturnType<typeof vi.fn>>,
  };
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireAdmin).mockResolvedValue(ADMIN as never);
  vi.mocked(revalidateWebPaths).mockReturnValue(undefined);
  doubles().auditLog.create.mockResolvedValue({});
  doubles().machine.update.mockResolvedValue({});
  doubles().machine.delete.mockResolvedValue({});
  doubles().category.update.mockResolvedValue({});
  doubles().category.delete.mockResolvedValue({});
  doubles().machine.findMany.mockResolvedValue([]);
});

describe('review actions are SUPER_ADMIN only', () => {
  it('refuses an anonymous caller for all four actions', async () => {
    vi.mocked(requireAdmin).mockResolvedValue(null as never);

    await expect(approveMachine('machine-1')).resolves.toEqual({
      ok: false,
      error: 'unauthorized',
    });
    await expect(approveCategory('category-1')).resolves.toEqual({
      ok: false,
      error: 'unauthorized',
    });
    await expect(rejectMachine('machine-1')).resolves.toEqual({
      ok: false,
      error: 'unauthorized',
    });
    await expect(rejectCategory('category-1')).resolves.toEqual({
      ok: false,
      error: 'unauthorized',
    });

    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(doubles().auditLog.create).not.toHaveBeenCalled();
  });

  it('refuses an EDITOR for all four actions', async () => {
    vi.mocked(requireAdmin).mockResolvedValue(EDITOR as never);

    await expect(approveMachine('machine-1')).resolves.toEqual({
      ok: false,
      error: 'unauthorized',
    });
    await expect(approveCategory('category-1')).resolves.toEqual({
      ok: false,
      error: 'unauthorized',
    });
    await expect(rejectMachine('machine-1')).resolves.toEqual({
      ok: false,
      error: 'unauthorized',
    });
    await expect(rejectCategory('category-1')).resolves.toEqual({
      ok: false,
      error: 'unauthorized',
    });

    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(doubles().auditLog.create).not.toHaveBeenCalled();
  });

  it('rejects malformed ids before opening a transaction', async () => {
    await expect(approveMachine('../../etc/passwd')).resolves.toEqual({
      ok: false,
      error: 'not_found',
    });
    await expect(rejectCategory(' ')).resolves.toEqual({
      ok: false,
      error: 'not_found',
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});

describe('approveMachine', () => {
  it('publishes only a row matching the shared pending predicate and audits it', async () => {
    doubles().machine.findFirst.mockResolvedValue(PENDING_MACHINE);

    await expect(approveMachine(PENDING_MACHINE.id)).resolves.toEqual({
      ok: true,
      slug: PENDING_MACHINE.slug,
    });

    expect(doubles().machine.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: PENDING_MACHINE.id,
          isPublished: false,
          createdBy: { role: 'EDITOR' },
        },
      })
    );
    expect(doubles().machine.update).toHaveBeenCalledWith({
      where: { id: PENDING_MACHINE.id },
      data: { isPublished: true },
    });

    const audit = doubles().auditLog.create.mock.calls[0][0].data;
    expect(audit).toMatchObject({
      action: 'MACHINE_APPROVE',
      entity: `Machine:${PENDING_MACHINE.slug}`,
      adminUserId: ADMIN.user.id,
      actorEmail: ADMIN.user.email,
      actorName: ADMIN.user.name,
    });
    expect(audit.details.changes).toContainEqual({
      field: 'isPublished',
      labelKey: 'isPublished',
      type: 'boolean',
      from: false,
      to: true,
    });

    expect(revalidateWebPaths).toHaveBeenCalledWith([
      '/',
      `/machines/${PENDING_MACHINE.slug}`,
      `/categories/${PENDING_MACHINE.category.slug}`,
      '/machines/related-machine',
    ]);
  });

  it('leaves a non-pending row untouched', async () => {
    doubles().machine.findFirst.mockResolvedValue(null);

    await expect(approveMachine(PENDING_MACHINE.id)).resolves.toEqual({
      ok: false,
      error: 'not_pending',
    });

    expect(doubles().machine.update).not.toHaveBeenCalled();
    expect(doubles().auditLog.create).not.toHaveBeenCalled();
    expect(revalidateWebPaths).not.toHaveBeenCalled();
  });
});

describe('approveCategory', () => {
  it('publishes the category, audits it and revalidates its published machines', async () => {
    doubles().category.findFirst.mockResolvedValue(PENDING_CATEGORY);
    doubles().machine.findMany.mockResolvedValue([
      { slug: 'machine-a' },
      { slug: 'machine-b' },
    ]);

    await expect(approveCategory(PENDING_CATEGORY.id)).resolves.toEqual({
      ok: true,
      slug: PENDING_CATEGORY.slug,
    });

    expect(doubles().category.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: PENDING_CATEGORY.id,
          isPublished: false,
          createdBy: { role: 'EDITOR' },
        },
      })
    );
    expect(doubles().machine.findMany).toHaveBeenCalledWith({
      where: { categoryId: PENDING_CATEGORY.id, isPublished: true },
      select: { slug: true },
    });
    expect(doubles().category.update).toHaveBeenCalledWith({
      where: { id: PENDING_CATEGORY.id },
      data: { isPublished: true },
    });

    const audit = doubles().auditLog.create.mock.calls[0][0].data;
    expect(audit).toMatchObject({
      action: 'CATEGORY_APPROVE',
      entity: `MachineCategory:${PENDING_CATEGORY.slug}`,
      adminUserId: ADMIN.user.id,
    });
    expect(revalidateWebPaths).toHaveBeenCalledWith([
      '/',
      '/categories',
      `/categories/${PENDING_CATEGORY.slug}`,
      '/machines/machine-a',
      '/machines/machine-b',
    ]);
  });

  it('does nothing when the row is no longer pending', async () => {
    doubles().category.findFirst.mockResolvedValue(null);

    await expect(approveCategory(PENDING_CATEGORY.id)).resolves.toEqual({
      ok: false,
      error: 'not_pending',
    });

    expect(doubles().category.update).not.toHaveBeenCalled();
    expect(doubles().auditLog.create).not.toHaveBeenCalled();
  });
});

describe('rejectMachine', () => {
  it('deletes a pending machine through the shared helper and writes the reject audit row', async () => {
    doubles().machine.findUnique.mockResolvedValue(PENDING_MACHINE);

    await expect(rejectMachine(PENDING_MACHINE.id)).resolves.toEqual({
      ok: true,
      slug: PENDING_MACHINE.slug,
    });

    expect(doubles().machine.delete).toHaveBeenCalledWith({
      where: { id: PENDING_MACHINE.id },
    });
    const audit = doubles().auditLog.create.mock.calls[0][0].data;
    expect(audit).toMatchObject({
      action: 'MACHINE_REJECT',
      entity: `Machine:${PENDING_MACHINE.slug}`,
      adminUserId: ADMIN.user.id,
    });
    expect(revalidateWebPaths).toHaveBeenCalledWith([
      '/',
      `/categories/${PENDING_MACHINE.category.slug}`,
      `/machines/${PENDING_MACHINE.slug}`,
    ]);
  });

  it('refuses a machine that is published, owner-authored or gone', async () => {
    for (const row of [
      null,
      { ...PENDING_MACHINE, isPublished: true },
      { ...PENDING_MACHINE, createdBy: { role: 'SUPER_ADMIN' } },
      { ...PENDING_MACHINE, createdBy: null },
    ]) {
      doubles().machine.findUnique.mockResolvedValue(row);
      await expect(rejectMachine(PENDING_MACHINE.id)).resolves.toEqual({
        ok: false,
        error: row === null ? 'not_found' : 'not_pending',
      });
    }

    expect(doubles().machine.delete).not.toHaveBeenCalled();
    expect(doubles().auditLog.create).not.toHaveBeenCalled();
  });
});

describe('rejectCategory', () => {
  it('deletes an empty pending category and writes the reject audit row', async () => {
    doubles().category.findUnique.mockResolvedValue(PENDING_CATEGORY);

    await expect(rejectCategory(PENDING_CATEGORY.id)).resolves.toEqual({
      ok: true,
      slug: PENDING_CATEGORY.slug,
    });

    expect(doubles().category.delete).toHaveBeenCalledWith({
      where: { id: PENDING_CATEGORY.id },
    });
    const audit = doubles().auditLog.create.mock.calls[0][0].data;
    expect(audit).toMatchObject({
      action: 'CATEGORY_REJECT',
      entity: `MachineCategory:${PENDING_CATEGORY.slug}`,
      adminUserId: ADMIN.user.id,
    });
    expect(revalidateWebPaths).toHaveBeenCalledWith([
      '/',
      '/categories',
      `/categories/${PENDING_CATEGORY.slug}`,
    ]);
  });

  it('blocks a category that still contains machines, deleting nothing', async () => {
    doubles().category.findUnique.mockResolvedValue({
      ...PENDING_CATEGORY,
      _count: { machines: 3 },
    });

    await expect(rejectCategory(PENDING_CATEGORY.id)).resolves.toEqual({
      ok: false,
      error: 'has_machines',
      machineCount: 3,
    });

    expect(doubles().category.delete).not.toHaveBeenCalled();
    expect(doubles().auditLog.create).not.toHaveBeenCalled();
    expect(revalidateWebPaths).not.toHaveBeenCalled();
  });

  it('refuses a category that stopped being pending', async () => {
    doubles().category.findUnique.mockResolvedValue({
      ...PENDING_CATEGORY,
      isPublished: true,
    });

    await expect(rejectCategory(PENDING_CATEGORY.id)).resolves.toEqual({
      ok: false,
      error: 'not_pending',
    });

    expect(doubles().category.delete).not.toHaveBeenCalled();
    expect(doubles().auditLog.create).not.toHaveBeenCalled();
  });
});
