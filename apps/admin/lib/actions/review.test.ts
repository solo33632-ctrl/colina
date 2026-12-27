import { beforeEach, describe, expect, it, vi } from 'vitest';
import { prisma } from '@colina/db';
import { requireAdmin } from '../admin-action';
import { revalidateWebPaths } from '../revalidate-web';
import {
  approveCategory,
  approveMachine,
  approveMaintenanceCategory,
  approveMaintenanceShowcase,
  rejectCategory,
  rejectMachine,
  rejectMaintenanceCategory,
  rejectMaintenanceShowcase,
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
  const txMaintenanceCategory = {
    findFirst: vi.fn(),
    findUnique: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  };
  const txMaintenanceShowcase = {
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
        maintenanceCategory: txMaintenanceCategory,
        maintenanceShowcase: txMaintenanceShowcase,
        auditLog: txAuditLog,
      })
    ),
  };
  (prisma as Record<string, unknown>).txMachine = txMachine;
  (prisma as Record<string, unknown>).txCategory = txCategory;
  (prisma as Record<string, unknown>).txMaintenanceCategory =
    txMaintenanceCategory;
  (prisma as Record<string, unknown>).txMaintenanceShowcase =
    txMaintenanceShowcase;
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

const PENDING_MAINTENANCE_CATEGORY = {
  id: 'mcat-1',
  nameEn: 'Pending maintenance category',
  nameAr: 'تصنيف صيانة معلّق',
  slug: 'pending-maintenance-category',
  isPublished: false,
  createdById: EDITOR.user.id,
  createdBy: { role: 'EDITOR' },
  _count: { items: 0 },
  items: [{ id: 'showcase-1' }],
};

const PENDING_MAINTENANCE_SHOWCASE = {
  id: 'showcase-1',
  nameEn: 'Pending showcase',
  nameAr: 'معرض معلّق',
  isPublished: false,
  createdById: EDITOR.user.id,
  createdBy: { role: 'EDITOR' },
  categoryId: PENDING_MAINTENANCE_CATEGORY.id,
  category: {
    nameEn: PENDING_MAINTENANCE_CATEGORY.nameEn,
    slug: PENDING_MAINTENANCE_CATEGORY.slug,
  },
  descriptionEn: null,
  descriptionAr: null,
  beforeImageUrl: 'https://example.test/before.jpg',
  afterImageUrl: 'https://example.test/after.jpg',
};

const doubles = () => {
  const mock = prisma as unknown as Record<string, unknown>;
  return {
    machine: mock.txMachine as Record<string, ReturnType<typeof vi.fn>>,
    category: mock.txCategory as Record<string, ReturnType<typeof vi.fn>>,
    maintenanceCategory: mock.txMaintenanceCategory as Record<
      string,
      ReturnType<typeof vi.fn>
    >,
    maintenanceShowcase: mock.txMaintenanceShowcase as Record<
      string,
      ReturnType<typeof vi.fn>
    >,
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
  doubles().maintenanceCategory.update.mockResolvedValue({});
  doubles().maintenanceCategory.delete.mockResolvedValue({});
  doubles().maintenanceShowcase.update.mockResolvedValue({});
  doubles().maintenanceShowcase.delete.mockResolvedValue({});
});

describe('review actions are SUPER_ADMIN only', () => {
  it('refuses an anonymous caller for all eight actions', async () => {
    vi.mocked(requireAdmin).mockResolvedValue(null as never);

    for (const action of [
      approveMachine,
      approveCategory,
      approveMaintenanceCategory,
      approveMaintenanceShowcase,
      rejectMachine,
      rejectCategory,
      rejectMaintenanceCategory,
      rejectMaintenanceShowcase,
    ]) {
      await expect(action('id-1')).resolves.toEqual({
        ok: false,
        error: 'unauthorized',
      });
    }

    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(doubles().auditLog.create).not.toHaveBeenCalled();
  });

  it('refuses an EDITOR for all eight actions', async () => {
    vi.mocked(requireAdmin).mockResolvedValue(EDITOR as never);

    for (const action of [
      approveMachine,
      approveCategory,
      approveMaintenanceCategory,
      approveMaintenanceShowcase,
      rejectMachine,
      rejectCategory,
      rejectMaintenanceCategory,
      rejectMaintenanceShowcase,
    ]) {
      await expect(action('id-1')).resolves.toEqual({
        ok: false,
        error: 'unauthorized',
      });
    }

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


describe('approveMaintenanceCategory', () => {
  it('publishes only a pending maintenance category and revalidates its pages', async () => {
    doubles().maintenanceCategory.findFirst.mockResolvedValue(
      PENDING_MAINTENANCE_CATEGORY
    );

    await expect(
      approveMaintenanceCategory(PENDING_MAINTENANCE_CATEGORY.id)
    ).resolves.toEqual({
      ok: true,
      slug: PENDING_MAINTENANCE_CATEGORY.slug,
    });

    expect(doubles().maintenanceCategory.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: PENDING_MAINTENANCE_CATEGORY.id,
          isPublished: false,
          createdBy: { role: 'EDITOR' },
        },
      })
    );
    expect(doubles().maintenanceCategory.update).toHaveBeenCalledWith({
      where: { id: PENDING_MAINTENANCE_CATEGORY.id },
      data: { isPublished: true },
    });
    const audit = doubles().auditLog.create.mock.calls[0][0].data;
    expect(audit).toMatchObject({
      action: 'MAINTENANCE_CATEGORY_APPROVE',
      entity: `MaintenanceCategory:${PENDING_MAINTENANCE_CATEGORY.slug}`,
      adminUserId: ADMIN.user.id,
    });
    expect(audit.details.changes).toContainEqual(
      expect.objectContaining({
        field: 'isPublished',
        from: false,
        to: true,
      })
    );
    expect(revalidateWebPaths).toHaveBeenCalledWith([
      '/',
      '/maintenance',
      `/maintenance/${PENDING_MAINTENANCE_CATEGORY.slug}`,
      `/maintenance/${PENDING_MAINTENANCE_CATEGORY.slug}/showcase-1`,
    ]);
  });

  it('does nothing when the category is no longer pending', async () => {
    doubles().maintenanceCategory.findFirst.mockResolvedValue(null);

    await expect(
      approveMaintenanceCategory(PENDING_MAINTENANCE_CATEGORY.id)
    ).resolves.toEqual({ ok: false, error: 'not_pending' });
    expect(doubles().maintenanceCategory.update).not.toHaveBeenCalled();
    expect(doubles().auditLog.create).not.toHaveBeenCalled();
    expect(revalidateWebPaths).not.toHaveBeenCalled();
  });
});

describe('approveMaintenanceShowcase', () => {
  it('publishes a pending maintenance machine and revalidates its public paths', async () => {
    doubles().maintenanceShowcase.findFirst.mockResolvedValue(
      PENDING_MAINTENANCE_SHOWCASE
    );

    await expect(
      approveMaintenanceShowcase(PENDING_MAINTENANCE_SHOWCASE.id)
    ).resolves.toEqual({
      ok: true,
      id: PENDING_MAINTENANCE_SHOWCASE.id,
    });

    expect(doubles().maintenanceShowcase.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: PENDING_MAINTENANCE_SHOWCASE.id,
          isPublished: false,
          createdBy: { role: 'EDITOR' },
        },
      })
    );
    expect(doubles().maintenanceShowcase.update).toHaveBeenCalledWith({
      where: { id: PENDING_MAINTENANCE_SHOWCASE.id },
      data: { isPublished: true },
    });
    const audit = doubles().auditLog.create.mock.calls[0][0].data;
    expect(audit).toMatchObject({
      action: 'MAINTENANCE_SHOWCASE_APPROVE',
      entity: `MaintenanceShowcase:${PENDING_MAINTENANCE_SHOWCASE.id}`,
      adminUserId: ADMIN.user.id,
    });
    expect(revalidateWebPaths).toHaveBeenCalledWith([
      '/',
      '/maintenance',
      `/maintenance/${PENDING_MAINTENANCE_CATEGORY.slug}`,
      `/maintenance/${PENDING_MAINTENANCE_CATEGORY.slug}/${PENDING_MAINTENANCE_SHOWCASE.id}`,
    ]);
  });

  it('does nothing when the showcase is no longer pending', async () => {
    doubles().maintenanceShowcase.findFirst.mockResolvedValue(null);

    await expect(
      approveMaintenanceShowcase(PENDING_MAINTENANCE_SHOWCASE.id)
    ).resolves.toEqual({ ok: false, error: 'not_pending' });
    expect(doubles().maintenanceShowcase.update).not.toHaveBeenCalled();
    expect(doubles().auditLog.create).not.toHaveBeenCalled();
    expect(revalidateWebPaths).not.toHaveBeenCalled();
  });
});

describe('rejectMaintenanceShowcase', () => {
  it('deletes a pending showcase with a reject audit row and revalidates', async () => {
    doubles().maintenanceShowcase.findUnique.mockResolvedValue(
      PENDING_MAINTENANCE_SHOWCASE
    );

    await expect(
      rejectMaintenanceShowcase(PENDING_MAINTENANCE_SHOWCASE.id)
    ).resolves.toEqual({
      ok: true,
      id: PENDING_MAINTENANCE_SHOWCASE.id,
    });

    expect(doubles().maintenanceShowcase.delete).toHaveBeenCalledWith({
      where: { id: PENDING_MAINTENANCE_SHOWCASE.id },
    });
    const audit = doubles().auditLog.create.mock.calls[0][0].data;
    expect(audit).toMatchObject({
      action: 'MAINTENANCE_SHOWCASE_REJECT',
      entity: `MaintenanceShowcase:${PENDING_MAINTENANCE_SHOWCASE.id}`,
      adminUserId: ADMIN.user.id,
    });
    expect(revalidateWebPaths).toHaveBeenCalledWith([
      '/',
      '/maintenance',
      `/maintenance/${PENDING_MAINTENANCE_CATEGORY.slug}`,
      `/maintenance/${PENDING_MAINTENANCE_CATEGORY.slug}/${PENDING_MAINTENANCE_SHOWCASE.id}`,
    ]);
  });

  it('refuses a published or full-admin showcase', async () => {
    for (const row of [
      { ...PENDING_MAINTENANCE_SHOWCASE, isPublished: true },
      {
        ...PENDING_MAINTENANCE_SHOWCASE,
        createdBy: { role: 'SUPER_ADMIN' },
      },
    ]) {
      doubles().maintenanceShowcase.findUnique.mockResolvedValue(row);
      await expect(
        rejectMaintenanceShowcase(PENDING_MAINTENANCE_SHOWCASE.id)
      ).resolves.toEqual({ ok: false, error: 'not_pending' });
    }
    expect(doubles().maintenanceShowcase.delete).not.toHaveBeenCalled();
    expect(doubles().auditLog.create).not.toHaveBeenCalled();
  });
});

describe('rejectMaintenanceCategory', () => {
  it('deletes an empty pending category with a reject audit row', async () => {
    doubles().maintenanceCategory.findUnique.mockResolvedValue({
      ...PENDING_MAINTENANCE_CATEGORY,
      _count: { items: 0 },
      items: [],
    });

    await expect(
      rejectMaintenanceCategory(PENDING_MAINTENANCE_CATEGORY.id)
    ).resolves.toEqual({
      ok: true,
      slug: PENDING_MAINTENANCE_CATEGORY.slug,
    });

    expect(doubles().maintenanceCategory.delete).toHaveBeenCalledWith({
      where: { id: PENDING_MAINTENANCE_CATEGORY.id },
    });
    const audit = doubles().auditLog.create.mock.calls[0][0].data;
    expect(audit).toMatchObject({
      action: 'MAINTENANCE_CATEGORY_REJECT',
      entity: `MaintenanceCategory:${PENDING_MAINTENANCE_CATEGORY.slug}`,
      adminUserId: ADMIN.user.id,
    });
    expect(revalidateWebPaths).toHaveBeenCalledWith([
      '/',
      '/maintenance',
      `/maintenance/${PENDING_MAINTENANCE_CATEGORY.slug}`,
    ]);
  });

  it('blocks a category that still contains maintenance machines', async () => {
    doubles().maintenanceCategory.findUnique.mockResolvedValue({
      ...PENDING_MAINTENANCE_CATEGORY,
      _count: { items: 2 },
    });

    await expect(
      rejectMaintenanceCategory(PENDING_MAINTENANCE_CATEGORY.id)
    ).resolves.toEqual({
      ok: false,
      error: 'has_items',
      itemCount: 2,
    });
    expect(doubles().maintenanceCategory.delete).not.toHaveBeenCalled();
    expect(doubles().auditLog.create).not.toHaveBeenCalled();
    expect(revalidateWebPaths).not.toHaveBeenCalled();
  });

  it('refuses a category that stopped being pending', async () => {
    doubles().maintenanceCategory.findUnique.mockResolvedValue({
      ...PENDING_MAINTENANCE_CATEGORY,
      isPublished: true,
    });

    await expect(
      rejectMaintenanceCategory(PENDING_MAINTENANCE_CATEGORY.id)
    ).resolves.toEqual({ ok: false, error: 'not_pending' });
    expect(doubles().maintenanceCategory.delete).not.toHaveBeenCalled();
  });
});
