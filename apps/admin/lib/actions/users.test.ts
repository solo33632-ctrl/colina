import { beforeEach, describe, expect, it, vi } from 'vitest';
import { prisma } from '@colina/db';
import { requirePermission } from '../permissions';
import { USER_CONTENT_PLAN_LIMITS } from '../schemas';
import {
  deleteMachineInTransaction,
  deleteCategoryInTransaction,
  deleteMaintenanceCategoryInTransaction,
  deleteMaintenanceShowcaseInTransaction,
} from '../entity-delete';
import { revalidateWebPaths } from '../revalidate-web';
import { createEditor, deleteAdminUser, resetEditorPassword } from './users';

vi.mock('@colina/db', () => {
  const txAdminUser = {
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    findUnique: vi.fn(),
  };
  const txAuditLog = {
    create: vi.fn(),
    deleteMany: vi.fn(),
    count: vi.fn(),
  };
  const txMachine = { findMany: vi.fn() };
  const txMachineImage = { deleteMany: vi.fn() };
  const txMachineCategory = { findMany: vi.fn(), updateMany: vi.fn() };
  const txMaintenanceShowcase = { findMany: vi.fn() };
  const txMaintenanceCategory = { findMany: vi.fn() };
  const prisma = {
    $transaction: vi.fn((callback: (tx: unknown) => Promise<unknown>) =>
      callback({
        adminUser: txAdminUser,
        auditLog: txAuditLog,
        machine: txMachine,
        machineImage: txMachineImage,
        machineCategory: txMachineCategory,
        maintenanceShowcase: txMaintenanceShowcase,
        maintenanceCategory: txMaintenanceCategory,
      })
    ),
    adminUser: {
      findUnique: vi.fn(),
      count: vi.fn(),
    },
  };
  (prisma as Record<string, unknown>).txAdminUser = txAdminUser;
  (prisma as Record<string, unknown>).txAuditLog = txAuditLog;
  (prisma as Record<string, unknown>).txMachine = txMachine;
  (prisma as Record<string, unknown>).txMachineImage = txMachineImage;
  (prisma as Record<string, unknown>).txMachineCategory = txMachineCategory;
  (prisma as Record<string, unknown>).txMaintenanceShowcase =
    txMaintenanceShowcase;
  (prisma as Record<string, unknown>).txMaintenanceCategory =
    txMaintenanceCategory;
  return { prisma };
});

vi.mock('argon2', () => ({
  default: {
    hash: vi.fn(async (value: string) => `hashed:${value}`),
  },
}));

vi.mock('../permissions', () => ({
  requirePermission: vi.fn(),
}));

vi.mock('../entity-delete', () => ({
  deleteMachineInTransaction: vi.fn(),
  deleteCategoryInTransaction: vi.fn(),
  deleteMaintenanceCategoryInTransaction: vi.fn(),
  deleteMaintenanceShowcaseInTransaction: vi.fn(),
}));

vi.mock('../revalidate-web', () => ({
  revalidateWebPaths: vi.fn(),
}));

vi.mock('next/server', () => ({
  after: vi.fn((callback: () => unknown) => callback()),
}));

vi.mock('next-intl/server', () => ({
  getTranslations: vi.fn(async () => (key: string) => `msg-${key}`),
}));

const SESSION = {
  user: {
    id: 'admin-1',
    email: 'admin@example.com',
    name: 'Admin One',
    role: 'SUPER_ADMIN',
  },
};

const EDITOR_TARGET = {
  id: 'editor-1',
  name: 'Editor One',
  email: 'editor@example.com',
  role: 'EDITOR' as const,
};

const SUPER_TARGET = {
  id: 'admin-2',
  name: 'Second Admin',
  email: 'second@example.com',
  role: 'SUPER_ADMIN' as const,
};

const CREATE_INPUT = {
  name: 'New Editor',
  email: 'new-editor@example.com',
  password: 'correct-horse-battery',
};

const doubles = () => {
  const mock = prisma as unknown as Record<string, unknown>;
  return {
    adminUser: mock.txAdminUser as Record<string, ReturnType<typeof vi.fn>>,
    auditLog: mock.txAuditLog as Record<string, ReturnType<typeof vi.fn>>,
    machine: mock.txMachine as Record<string, ReturnType<typeof vi.fn>>,
    machineImage: mock.txMachineImage as Record<
      string,
      ReturnType<typeof vi.fn>
    >,
    category: mock.txMachineCategory as Record<
      string,
      ReturnType<typeof vi.fn>
    >,
    maintenanceShowcase: mock.txMaintenanceShowcase as Record<
      string,
      ReturnType<typeof vi.fn>
    >,
    maintenanceCategory: mock.txMaintenanceCategory as Record<
      string,
      ReturnType<typeof vi.fn>
    >,
    outerFindUnique: prisma.adminUser.findUnique as unknown as ReturnType<
      typeof vi.fn
    >,
    outerCount: prisma.adminUser.count as unknown as ReturnType<typeof vi.fn>,
  };
};

const DELETE_INPUT = {
  id: EDITOR_TARGET.id,
  mode: 'account' as const,
  deleteContent: false,
  confirmEmail: '',
};

const EMPTY_PLAN = {
  deleteMachineIds: [],
  deleteCategoryIds: [],
  deleteMaintenanceShowcaseIds: [],
  deleteMaintenanceCategoryIds: [],
  removeMachineImages: [],
  removeCategoryImages: [],
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requirePermission).mockResolvedValue(SESSION as never);

  doubles().adminUser.create.mockResolvedValue({
    id: 'editor-2',
    name: CREATE_INPUT.name,
    email: CREATE_INPUT.email,
    role: 'EDITOR',
  });
  doubles().adminUser.update.mockResolvedValue({});
  doubles().adminUser.delete.mockResolvedValue({});
  doubles().adminUser.findUnique.mockResolvedValue(EDITOR_TARGET);
  doubles().auditLog.create.mockResolvedValue({});
  doubles().auditLog.deleteMany.mockResolvedValue({ count: 3 });
  doubles().auditLog.count.mockResolvedValue(3);
  doubles().machine.findMany.mockResolvedValue([]);
  doubles().machineImage.deleteMany.mockResolvedValue({ count: 1 });
  doubles().category.findMany.mockResolvedValue([]);
  doubles().category.updateMany.mockResolvedValue({ count: 1 });
  doubles().maintenanceShowcase.findMany.mockResolvedValue([]);
  doubles().maintenanceCategory.findMany.mockResolvedValue([]);
  doubles().outerFindUnique.mockResolvedValue(EDITOR_TARGET);
  doubles().outerCount.mockResolvedValue(1);
  vi.mocked(deleteMachineInTransaction).mockImplementation(async (_tx, id) => ({
    ok: true,
    slug: `${id}-slug`,
    categorySlug: 'cat',
  }));
  vi.mocked(deleteCategoryInTransaction).mockImplementation(
    async (_tx, id) => ({ ok: true, slug: `${id}-slug` })
  );
  vi.mocked(deleteMaintenanceShowcaseInTransaction).mockImplementation(
    async (_tx, id) => ({
      ok: true,
      id,
      categorySlug: 'maint-cat',
    })
  );
  vi.mocked(deleteMaintenanceCategoryInTransaction).mockImplementation(
    async (_tx, id) => ({ ok: true, slug: `${id}-slug`, showcaseIds: [] })
  );
});

describe('createEditor', () => {
  it('refuses a caller without users:manage', async () => {
    vi.mocked(requirePermission).mockResolvedValue(null);

    await expect(createEditor(CREATE_INPUT)).resolves.toEqual({
      ok: false,
      error: 'unauthorized',
    });
    expect(doubles().adminUser.create).not.toHaveBeenCalled();
  });

  it('rejects an invalid input before touching the database', async () => {
    const result = await createEditor({ ...CREATE_INPUT, password: 'short' });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBe('validation_failed');
      expect(result.issues?.[0]?.field).toBe('password');
    }
    expect(doubles().adminUser.create).not.toHaveBeenCalled();
  });

  it('creates an EDITOR with a hash and one USER_CREATE audit row', async () => {
    const result = await createEditor(CREATE_INPUT);

    expect(result).toEqual({ ok: true, id: 'editor-2' });
    const createData = doubles().adminUser.create.mock.calls[0][0].data;
    expect(createData).toMatchObject({
      role: 'EDITOR',
      name: CREATE_INPUT.name,
      email: CREATE_INPUT.email,
      passwordHash: `hashed:${CREATE_INPUT.password}`,
    });

    const audit = doubles().auditLog.create.mock.calls[0][0].data;
    expect(audit).toMatchObject({
      adminUserId: 'admin-1',
      actorEmail: 'admin@example.com',
      actorName: 'Admin One',
      action: 'USER_CREATE',
      entity: 'AdminUser:editor-2',
    });
    expect(audit.details).toMatchObject({
      label: { en: CREATE_INPUT.email, ar: CREATE_INPUT.email },
      search: `${CREATE_INPUT.email} ${CREATE_INPUT.email}`,
    });
    expect(
      audit.details.changes.map((change: { field: string }) => change.field)
    ).toEqual(['name', 'email']);
    expect(JSON.stringify(audit)).not.toContain(CREATE_INPUT.password);
  });

  it('maps a unique email violation to email_taken', async () => {
    doubles().adminUser.create.mockRejectedValue({ code: 'P2002' });

    await expect(createEditor(CREATE_INPUT)).resolves.toEqual({
      ok: false,
      error: 'email_taken',
    });
  });
});

describe('resetEditorPassword', () => {
  const input = { id: 'editor-1', password: 'a-new-secure-password' };

  it('refuses a full-admin target', async () => {
    doubles().outerFindUnique.mockResolvedValue(SUPER_TARGET);

    await expect(resetEditorPassword(input)).resolves.toEqual({
      ok: false,
      error: 'protected_account',
    });
    expect(doubles().adminUser.update).not.toHaveBeenCalled();
  });

  it('returns not_found for a missing account', async () => {
    doubles().outerFindUnique.mockResolvedValue(null);

    await expect(resetEditorPassword(input)).resolves.toEqual({
      ok: false,
      error: 'not_found',
    });
  });

  it('stores a new hash, revokes sessions and audits without the password', async () => {
    await expect(resetEditorPassword(input)).resolves.toEqual({ ok: true });

    const update = doubles().adminUser.update.mock.calls[0][0];
    expect(update.where).toEqual({ id: 'editor-1' });
    expect(update.data).toMatchObject({
      passwordHash: `hashed:${input.password}`,
      passwordResetTokenHash: null,
      passwordResetTokenExpiresAt: null,
      sessionVersion: { increment: 1 },
    });

    const audit = doubles().auditLog.create.mock.calls[0][0].data;
    expect(audit).toMatchObject({
      adminUserId: 'admin-1',
      actorEmail: 'admin@example.com',
      action: 'USER_PASSWORD_RESET',
      entity: 'AdminUser:editor-1',
      details: {
        changes: [],
        label: { en: 'editor@example.com', ar: 'editor@example.com' },
      },
    });
    expect(JSON.stringify(audit)).not.toContain(input.password);
    expect(JSON.stringify(audit)).not.toContain('hashed:');
  });
});

describe('deleteAdminUser', () => {
  it('refuses to delete the acting account', async () => {
    doubles().outerFindUnique.mockResolvedValue({
      ...EDITOR_TARGET,
      id: SESSION.user.id,
    });

    await expect(
      deleteAdminUser({ ...DELETE_INPUT, id: SESSION.user.id })
    ).resolves.toEqual({ ok: false, error: 'self' });
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(doubles().adminUser.delete).not.toHaveBeenCalled();
  });

  it('refuses the last full admin', async () => {
    doubles().outerFindUnique.mockResolvedValue(SUPER_TARGET);
    doubles().outerCount.mockResolvedValue(1);

    await expect(
      deleteAdminUser({ ...DELETE_INPUT, id: SUPER_TARGET.id })
    ).resolves.toEqual({ ok: false, error: 'last_admin' });
    expect(doubles().adminUser.delete).not.toHaveBeenCalled();
  });

  it('refuses another full admin even when it is not the last one', async () => {
    doubles().outerFindUnique.mockResolvedValue(SUPER_TARGET);
    doubles().outerCount.mockResolvedValue(2);

    await expect(
      deleteAdminUser({ ...DELETE_INPUT, id: SUPER_TARGET.id })
    ).resolves.toEqual({ ok: false, error: 'protected_account' });
    expect(doubles().adminUser.delete).not.toHaveBeenCalled();
  });

  it('requires the typed email for mode B', async () => {
    await expect(
      deleteAdminUser({
        ...DELETE_INPUT,
        mode: 'account_and_audit',
        confirmEmail: 'wrong@example.com',
      })
    ).resolves.toEqual({ ok: false, error: 'email_mismatch' });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('requires the typed email when content is selected', async () => {
    await expect(
      deleteAdminUser({
        ...DELETE_INPUT,
        deleteContent: true,
        confirmEmail: '',
      })
    ).resolves.toEqual({ ok: false, error: 'email_mismatch' });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('mode A keeps audit rows and the content, writes one USER_DELETE row', async () => {
    const result = await deleteAdminUser(DELETE_INPUT);

    expect(result).toEqual({
      ok: true,
      removedAuditRows: 0,
      deletedMachines: 0,
      deletedCategories: 0,
      deletedMaintenanceShowcases: 0,
      deletedMaintenanceCategories: 0,
      removedImages: 0,
      blockedCategories: [],
      blockedMaintenanceCategories: [],
    });
    expect(doubles().auditLog.deleteMany).not.toHaveBeenCalled();
    expect(doubles().machine.findMany).not.toHaveBeenCalled();
    expect(doubles().category.findMany).not.toHaveBeenCalled();
    expect(doubles().maintenanceShowcase.findMany).not.toHaveBeenCalled();
    expect(doubles().maintenanceCategory.findMany).not.toHaveBeenCalled();

    expect(doubles().adminUser.delete).toHaveBeenCalledWith({
      where: { id: 'editor-1' },
    });
    expect(doubles().auditLog.create).toHaveBeenCalledTimes(1);
    const audit = doubles().auditLog.create.mock.calls[0][0].data;
    expect(audit).toMatchObject({
      adminUserId: 'admin-1',
      actorEmail: 'admin@example.com',
      actorName: 'Admin One',
      action: 'USER_DELETE',
      entity: 'AdminUser:editor-1',
    });
    const fields = audit.details.changes.map(
      (change: { field: string; from: unknown }) => [change.field, change.from]
    );
    expect(fields).toEqual([
      ['name', 'Editor One'],
      ['email', 'editor@example.com'],
      ['mode', 'account'],
      ['auditRows', 0],
      ['machines', 0],
      ['categories', 0],
      ['maintenanceMachines', 0],
      ['maintenanceCategories', 0],
      ['images', 0],
    ]);
  });

  it('mode B removes the target audit rows and reports the count', async () => {
    const result = await deleteAdminUser({
      ...DELETE_INPUT,
      mode: 'account_and_audit',
      confirmEmail: 'editor@example.com',
    });

    expect(result).toMatchObject({ ok: true, removedAuditRows: 3 });
    expect(doubles().auditLog.deleteMany).toHaveBeenCalledWith({
      where: { adminUserId: 'editor-1' },
    });
    expect(doubles().adminUser.delete).toHaveBeenCalled();
    const audit = doubles().auditLog.create.mock.calls[0][0].data;
    expect(audit.action).toBe('USER_DELETE');
    expect(audit.details.changes).toContainEqual(
      expect.objectContaining({ field: 'mode', from: 'account_and_audit' })
    );
  });

  it('deletes machines, then categories, and reports blocked categories', async () => {
    doubles().machine.findMany.mockResolvedValue([{ id: 'm1' }, { id: 'm2' }]);
    doubles().category.findMany.mockResolvedValue([
      { id: 'c1', nameEn: 'Free category', nameAr: 'فئة حرة' },
      { id: 'c2', nameEn: 'Busy category', nameAr: 'فئة مشغولة' },
    ]);
    vi.mocked(deleteMachineInTransaction).mockImplementation(async (_tx, id) =>
      id === 'm1'
        ? { ok: true, slug: 'm1-slug', categorySlug: 'm1-cat' }
        : { ok: true, slug: 'm2-slug', categorySlug: 'm2-cat' }
    );
    vi.mocked(deleteCategoryInTransaction).mockImplementation(
      async (_tx, id) =>
        id === 'c1'
          ? { ok: true, slug: 'c1-slug' }
          : { ok: false, error: 'has_machines', machineCount: 1 }
    );

    const result = await deleteAdminUser({
      ...DELETE_INPUT,
      mode: 'account_and_audit',
      deleteContent: true,
      confirmEmail: 'editor@example.com',
    });

    expect(result).toEqual({
      ok: true,
      removedAuditRows: 3,
      deletedMachines: 2,
      deletedCategories: 1,
      deletedMaintenanceShowcases: 0,
      deletedMaintenanceCategories: 0,
      removedImages: 0,
      blockedCategories: [{ nameEn: 'Busy category', nameAr: 'فئة مشغولة' }],
      blockedMaintenanceCategories: [],
    });
    expect(deleteMachineInTransaction).toHaveBeenCalledTimes(2);
    expect(deleteCategoryInTransaction).toHaveBeenCalledTimes(2);
    expect(deleteMachineInTransaction).toHaveBeenNthCalledWith(
      1,
      expect.anything(),
      'm1',
      SESSION
    );
    expect(deleteCategoryInTransaction).toHaveBeenNthCalledWith(
      1,
      expect.anything(),
      'c1',
      SESSION
    );

    expect(revalidateWebPaths).toHaveBeenCalledWith([
      '/',
      '/categories/m1-cat',
      '/machines/m1-slug',
      '/categories/m2-cat',
      '/machines/m2-slug',
      '/categories',
      '/categories/c1-slug',
    ]);

    const audit = doubles().auditLog.create.mock.calls[0][0].data;
    const counts = Object.fromEntries(
      audit.details.changes.map((change: { field: string; from: unknown }) => [
        change.field,
        change.from,
      ])
    );
    expect(counts).toMatchObject({
      mode: 'account_and_audit',
      auditRows: 3,
      machines: 2,
      categories: 1,
    });
    expect(JSON.stringify(audit)).not.toContain('password');
  });

  it('returns not_found when the account vanished before the transaction', async () => {
    doubles().adminUser.findUnique.mockResolvedValue(null);

    await expect(deleteAdminUser(DELETE_INPUT)).resolves.toEqual({
      ok: false,
      error: 'not_found',
    });
    expect(doubles().adminUser.delete).not.toHaveBeenCalled();
  });

  it('refuses a caller without users:manage before reading the plan', async () => {
    vi.mocked(requirePermission).mockResolvedValue(null);

    await expect(
      deleteAdminUser({
        ...DELETE_INPUT,
        content: { ...EMPTY_PLAN, deleteMachineIds: ['m1'] },
      })
    ).resolves.toEqual({ ok: false, error: 'unauthorized' });
    expect(doubles().outerFindUnique).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects duplicate ids and oversized plans at the schema boundary', async () => {
    const duplicate = await deleteAdminUser({
      ...DELETE_INPUT,
      content: {
        ...EMPTY_PLAN,
        deleteMachineIds: ['m1', 'm1'],
      },
    });
    expect(duplicate).toEqual({ ok: false, error: 'validation_failed' });
    expect(doubles().outerFindUnique).not.toHaveBeenCalled();

    const tooMany = Array.from(
      { length: USER_CONTENT_PLAN_LIMITS.machines + 1 },
      (_, index) => `m-${index}`
    );
    await expect(
      deleteAdminUser({
        ...DELETE_INPUT,
        content: { ...EMPTY_PLAN, deleteMachineIds: tooMany },
      })
    ).resolves.toEqual({ ok: false, error: 'validation_failed' });

    const longId = (prefix: string, index: number) =>
      `${prefix}-${index}`.padEnd(64, 'x');
    const oversized = {
      deleteMachineIds: Array.from(
        { length: USER_CONTENT_PLAN_LIMITS.machines },
        (_, index) => longId('m', index)
      ),
      deleteCategoryIds: Array.from(
        { length: USER_CONTENT_PLAN_LIMITS.categories },
        (_, index) => longId('c', index)
      ),
      deleteMaintenanceShowcaseIds: Array.from(
        { length: USER_CONTENT_PLAN_LIMITS.maintenanceShowcases },
        (_, index) => longId('s', index)
      ),
      deleteMaintenanceCategoryIds: Array.from(
        { length: USER_CONTENT_PLAN_LIMITS.maintenanceCategories },
        (_, index) => longId('mc', index)
      ),
      removeMachineImages: Array.from(
        { length: USER_CONTENT_PLAN_LIMITS.imageGroups },
        (_, index) => ({
          machineId: longId('x', index),
          imageIds: [longId('i', index)],
        })
      ),
      removeCategoryImages: [],
    };
    expect(
      new TextEncoder().encode(JSON.stringify(oversized)).length
    ).toBeGreaterThan(USER_CONTENT_PLAN_LIMITS.bytes);
    await expect(
      deleteAdminUser({
        ...DELETE_INPUT,
        content: oversized,
        confirmEmail: EDITOR_TARGET.email,
      })
    ).resolves.toEqual({ ok: false, error: 'validation_failed' });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('requires the typed email when the plan removes or deletes content', async () => {
    await expect(
      deleteAdminUser({
        ...DELETE_INPUT,
        content: {
          ...EMPTY_PLAN,
          removeMachineImages: [{ machineId: 'm1', imageIds: ['img1'] }],
        },
        confirmEmail: '',
      })
    ).resolves.toEqual({ ok: false, error: 'email_mismatch' });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('keeps the chosen machine and category while removing one image from each', async () => {
    doubles().machine.findMany.mockResolvedValue([
      {
        id: 'm-delete',
        nameEn: 'Delete machine',
        nameAr: 'آلة حذف',
        slug: 'delete-machine',
        createdById: EDITOR_TARGET.id,
        images: [{ id: 'img-delete' }],
      },
      {
        id: 'm-keep',
        nameEn: 'Keep machine',
        nameAr: 'آلة إبقاء',
        slug: 'keep-machine',
        createdById: EDITOR_TARGET.id,
        images: [{ id: 'img-1' }, { id: 'img-2' }, { id: 'img-3' }],
      },
    ]);
    doubles().category.findMany.mockResolvedValue([
      {
        id: 'c-keep',
        nameEn: 'Keep category',
        nameAr: 'فئة إبقاء',
        slug: 'keep-category',
        createdById: EDITOR_TARGET.id,
        image: 'https://example.test/category.jpg',
        machines: [{ id: 'm-keep' }],
      },
    ]);

    const result = await deleteAdminUser({
      ...DELETE_INPUT,
      content: {
        ...EMPTY_PLAN,
        deleteMachineIds: ['m-delete'],
        removeMachineImages: [{ machineId: 'm-keep', imageIds: ['img-2'] }],
        removeCategoryImages: ['c-keep'],
      },
      confirmEmail: EDITOR_TARGET.email,
    });

    expect(result).toEqual({
      ok: true,
      removedAuditRows: 0,
      deletedMachines: 1,
      deletedCategories: 0,
      deletedMaintenanceShowcases: 0,
      deletedMaintenanceCategories: 0,
      removedImages: 2,
      blockedCategories: [],
      blockedMaintenanceCategories: [],
    });
    expect(doubles().machineImage.deleteMany).toHaveBeenCalledWith({
      where: { machineId: 'm-keep', id: { in: ['img-2'] } },
    });
    expect(doubles().category.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'c-keep',
        createdById: EDITOR_TARGET.id,
        image: { not: null },
      },
      data: { image: null },
    });
    expect(deleteMachineInTransaction).toHaveBeenCalledTimes(1);
    expect(deleteMachineInTransaction).toHaveBeenCalledWith(
      expect.anything(),
      'm-delete',
      SESSION
    );
    expect(deleteCategoryInTransaction).not.toHaveBeenCalled();

    const audits = doubles().auditLog.create.mock.calls.map(
      (call) => call[0].data
    );
    expect(audits[0]).toMatchObject({
      action: 'MACHINE_IMAGE_REMOVE',
      entity: 'Machine:keep-machine',
      actorEmail: SESSION.user.email,
      details: {
        label: { en: 'Keep machine', ar: 'آلة إبقاء' },
        changes: [
          expect.objectContaining({
            field: 'images',
            from: 3,
            to: 2,
          }),
        ],
      },
    });
    expect(audits[1]).toMatchObject({
      action: 'CATEGORY_IMAGE_REMOVE',
      entity: 'MachineCategory:keep-category',
      details: {
        label: { en: 'Keep category', ar: 'فئة إبقاء' },
        changes: [
          expect.objectContaining({
            field: 'images',
            from: 1,
            to: 0,
          }),
        ],
      },
    });
    expect(audits[2]).toMatchObject({
      action: 'USER_DELETE',
      entity: `AdminUser:${EDITOR_TARGET.id}`,
    });
    expect(JSON.stringify(audits[0])).not.toContain('category.jpg');
    expect(revalidateWebPaths).toHaveBeenCalledWith([
      '/',
      '/machines/keep-machine',
      '/categories',
      '/categories/keep-category',
      '/categories/cat',
      '/machines/m-delete-slug',
    ]);
  });

  it('rejects unknown ids and ids that changed owner before writing', async () => {
    doubles().machine.findMany.mockResolvedValueOnce([]);
    await expect(
      deleteAdminUser({
        ...DELETE_INPUT,
        content: { ...EMPTY_PLAN, deleteMachineIds: ['m-missing'] },
        confirmEmail: EDITOR_TARGET.email,
      })
    ).resolves.toEqual({ ok: false, error: 'plan_changed' });

    doubles().machine.findMany.mockResolvedValueOnce([
      {
        id: 'm-foreign',
        nameEn: 'Foreign',
        nameAr: 'أجنبي',
        slug: 'foreign',
        createdById: 'another-editor',
        images: [],
      },
    ]);
    await expect(
      deleteAdminUser({
        ...DELETE_INPUT,
        content: { ...EMPTY_PLAN, deleteMachineIds: ['m-foreign'] },
        confirmEmail: EDITOR_TARGET.email,
      })
    ).resolves.toEqual({ ok: false, error: 'plan_changed' });

    doubles().category.findMany.mockResolvedValueOnce([
      {
        id: 'c-foreign',
        nameEn: 'Foreign category',
        nameAr: 'فئة أجنبية',
        slug: 'foreign-category',
        createdById: 'another-editor',
        image: null,
        machines: [],
      },
    ]);
    await expect(
      deleteAdminUser({
        ...DELETE_INPUT,
        content: { ...EMPTY_PLAN, deleteCategoryIds: ['c-foreign'] },
        confirmEmail: EDITOR_TARGET.email,
      })
    ).resolves.toEqual({ ok: false, error: 'plan_changed' });

    expect(deleteMachineInTransaction).not.toHaveBeenCalled();
    expect(deleteCategoryInTransaction).not.toHaveBeenCalled();
    expect(doubles().adminUser.delete).not.toHaveBeenCalled();
    expect(doubles().auditLog.create).not.toHaveBeenCalled();
  });

  it('rejects image ids that do not belong to the selected machine', async () => {
    doubles().machine.findMany.mockResolvedValue([
      {
        id: 'm-keep',
        nameEn: 'Keep machine',
        nameAr: 'آلة إبقاء',
        slug: 'keep-machine',
        createdById: EDITOR_TARGET.id,
        images: [{ id: 'img-1' }],
      },
    ]);

    await expect(
      deleteAdminUser({
        ...DELETE_INPUT,
        content: {
          ...EMPTY_PLAN,
          removeMachineImages: [
            { machineId: 'm-keep', imageIds: ['img-from-elsewhere'] },
          ],
        },
        confirmEmail: EDITOR_TARGET.email,
      })
    ).resolves.toEqual({ ok: false, error: 'plan_changed' });
    expect(doubles().machineImage.deleteMany).not.toHaveBeenCalled();
    expect(doubles().adminUser.delete).not.toHaveBeenCalled();
  });

  it('blocks deleting a category that still contains a kept machine', async () => {
    doubles().category.findMany.mockResolvedValue([
      {
        id: 'c-busy',
        nameEn: 'Busy category',
        nameAr: 'فئة مشغولة',
        slug: 'busy-category',
        createdById: EDITOR_TARGET.id,
        image: null,
        machines: [{ id: 'm-kept' }],
      },
    ]);

    await expect(
      deleteAdminUser({
        ...DELETE_INPUT,
        content: { ...EMPTY_PLAN, deleteCategoryIds: ['c-busy'] },
        confirmEmail: EDITOR_TARGET.email,
      })
    ).resolves.toEqual({
      ok: false,
      error: 'category_has_kept_machines',
    });
    expect(deleteCategoryInTransaction).not.toHaveBeenCalled();
    expect(doubles().adminUser.delete).not.toHaveBeenCalled();
  });

  it('deletes a category when every machine inside it is selected too', async () => {
    doubles().machine.findMany.mockResolvedValue([
      {
        id: 'm1',
        nameEn: 'Machine one',
        nameAr: 'آلة واحدة',
        slug: 'machine-one',
        createdById: EDITOR_TARGET.id,
        images: [],
      },
    ]);
    doubles().category.findMany.mockResolvedValue([
      {
        id: 'c1',
        nameEn: 'Category one',
        nameAr: 'فئة واحدة',
        slug: 'category-one',
        createdById: EDITOR_TARGET.id,
        image: null,
        machines: [{ id: 'm1' }],
      },
    ]);

    const result = await deleteAdminUser({
      ...DELETE_INPUT,
      content: {
        ...EMPTY_PLAN,
        deleteMachineIds: ['m1'],
        deleteCategoryIds: ['c1'],
      },
      confirmEmail: EDITOR_TARGET.email,
    });

    expect(result).toMatchObject({
      ok: true,
      deletedMachines: 1,
      deletedCategories: 1,
      removedImages: 0,
    });
    expect(deleteMachineInTransaction).toHaveBeenCalledWith(
      expect.anything(),
      'm1',
      SESSION
    );
    expect(deleteCategoryInTransaction).toHaveBeenCalledWith(
      expect.anything(),
      'c1',
      SESSION
    );
  });

  it('deletes maintenance machines then categories and revalidates maintenance paths', async () => {
    doubles().maintenanceShowcase.findMany.mockResolvedValue([
      {
        id: 's1',
        nameEn: 'Showcase one',
        nameAr: 'معرض واحد',
        createdById: EDITOR_TARGET.id,
        categoryId: 'mcat1',
      },
    ]);
    doubles().maintenanceCategory.findMany.mockResolvedValue([
      {
        id: 'mcat1',
        nameEn: 'Maintenance cat',
        nameAr: 'تصنيف صيانة',
        createdById: EDITOR_TARGET.id,
        items: [{ id: 's1' }],
      },
    ]);

    const result = await deleteAdminUser({
      ...DELETE_INPUT,
      content: {
        ...EMPTY_PLAN,
        deleteMaintenanceShowcaseIds: ['s1'],
        deleteMaintenanceCategoryIds: ['mcat1'],
      },
      confirmEmail: EDITOR_TARGET.email,
    });

    expect(result).toMatchObject({
      ok: true,
      deletedMaintenanceShowcases: 1,
      deletedMaintenanceCategories: 1,
      deletedMachines: 0,
      deletedCategories: 0,
    });
    expect(deleteMaintenanceShowcaseInTransaction).toHaveBeenCalledWith(
      expect.anything(),
      's1',
      SESSION
    );
    expect(deleteMaintenanceCategoryInTransaction).toHaveBeenCalledWith(
      expect.anything(),
      'mcat1',
      SESSION
    );
    expect(revalidateWebPaths).toHaveBeenCalledWith([
      '/',
      '/maintenance',
      '/maintenance/maint-cat',
      '/maintenance/maint-cat/s1',
      '/maintenance/mcat1-slug',
    ]);
    const audit = doubles().auditLog.create.mock.calls[0][0].data;
    const counts = Object.fromEntries(
      audit.details.changes.map((change: { field: string; from: unknown }) => [
        change.field,
        change.from,
      ])
    );
    expect(counts).toMatchObject({
      maintenanceMachines: 1,
      maintenanceCategories: 1,
    });
  });

  it('blocks deleting a maintenance category that still contains a kept maintenance machine', async () => {
    doubles().maintenanceCategory.findMany.mockResolvedValue([
      {
        id: 'mcat-busy',
        nameEn: 'Busy maintenance cat',
        nameAr: 'تصنيف صيانة مشغول',
        createdById: EDITOR_TARGET.id,
        items: [{ id: 's-kept' }],
      },
    ]);

    await expect(
      deleteAdminUser({
        ...DELETE_INPUT,
        content: {
          ...EMPTY_PLAN,
          deleteMaintenanceCategoryIds: ['mcat-busy'],
        },
        confirmEmail: EDITOR_TARGET.email,
      })
    ).resolves.toEqual({
      ok: false,
      error: 'maintenance_category_has_kept_machines',
    });
    expect(deleteMaintenanceCategoryInTransaction).not.toHaveBeenCalled();
    expect(doubles().adminUser.delete).not.toHaveBeenCalled();
  });

  it('rejects maintenance ids owned by another account before writing', async () => {
    doubles().maintenanceShowcase.findMany.mockResolvedValueOnce([
      {
        id: 's-foreign',
        nameEn: 'Foreign showcase',
        nameAr: 'معرض أجنبي',
        createdById: 'another-editor',
        categoryId: null,
      },
    ]);
    await expect(
      deleteAdminUser({
        ...DELETE_INPUT,
        content: {
          ...EMPTY_PLAN,
          deleteMaintenanceShowcaseIds: ['s-foreign'],
        },
        confirmEmail: EDITOR_TARGET.email,
      })
    ).resolves.toEqual({ ok: false, error: 'plan_changed' });

    doubles().maintenanceCategory.findMany.mockResolvedValueOnce([
      {
        id: 'mcat-foreign',
        nameEn: 'Foreign maintenance cat',
        nameAr: 'تصنيف صيانة أجنبي',
        createdById: 'another-editor',
        items: [],
      },
    ]);
    await expect(
      deleteAdminUser({
        ...DELETE_INPUT,
        content: {
          ...EMPTY_PLAN,
          deleteMaintenanceCategoryIds: ['mcat-foreign'],
        },
        confirmEmail: EDITOR_TARGET.email,
      })
    ).resolves.toEqual({ ok: false, error: 'plan_changed' });
    expect(deleteMaintenanceShowcaseInTransaction).not.toHaveBeenCalled();
    expect(deleteMaintenanceCategoryInTransaction).not.toHaveBeenCalled();
  });

  it('legacy deleteContent also removes maintenance content and reports blocked maintenance categories', async () => {
    doubles().maintenanceShowcase.findMany.mockResolvedValue([{ id: 's1' }]);
    doubles().maintenanceCategory.findMany.mockResolvedValue([
      {
        id: 'mcat1',
        nameEn: 'Free maintenance cat',
        nameAr: 'تصنيف صيانة حر',
      },
      {
        id: 'mcat2',
        nameEn: 'Busy maintenance cat',
        nameAr: 'تصنيف صيانة مشغول',
      },
    ]);
    vi.mocked(deleteMaintenanceCategoryInTransaction).mockImplementation(
      async (_tx, id) =>
        id === 'mcat1'
          ? { ok: true, slug: 'free-maint', showcaseIds: [] }
          : { ok: false, error: 'has_items', itemCount: 1 }
    );

    const result = await deleteAdminUser({
      ...DELETE_INPUT,
      mode: 'account_and_audit',
      deleteContent: true,
      confirmEmail: EDITOR_TARGET.email,
    });

    expect(result).toMatchObject({
      ok: true,
      deletedMaintenanceShowcases: 1,
      deletedMaintenanceCategories: 1,
      blockedMaintenanceCategories: [
        { nameEn: 'Busy maintenance cat', nameAr: 'تصنيف صيانة مشغول' },
      ],
    });
    expect(deleteMaintenanceShowcaseInTransaction).toHaveBeenCalledTimes(1);
    expect(deleteMaintenanceCategoryInTransaction).toHaveBeenCalledTimes(2);
  });

  it('aborts later writes when a planned operation fails inside the transaction', async () => {
    doubles().machine.findMany.mockResolvedValue([
      {
        id: 'm-keep',
        nameEn: 'Keep machine',
        nameAr: 'آلة إبقاء',
        slug: 'keep-machine',
        createdById: EDITOR_TARGET.id,
        images: [{ id: 'img-1' }, { id: 'img-2' }],
      },
      {
        id: 'm-delete',
        nameEn: 'Delete machine',
        nameAr: 'آلة حذف',
        slug: 'delete-machine',
        createdById: EDITOR_TARGET.id,
        images: [],
      },
    ]);
    doubles().machineImage.deleteMany.mockResolvedValue({ count: 1 });
    vi.mocked(deleteMachineInTransaction).mockRejectedValueOnce(
      new Error('simulated write failure')
    );

    const result = await deleteAdminUser({
      ...DELETE_INPUT,
      content: {
        ...EMPTY_PLAN,
        deleteMachineIds: ['m-delete'],
        removeMachineImages: [{ machineId: 'm-keep', imageIds: ['img-1'] }],
      },
      confirmEmail: EDITOR_TARGET.email,
    });

    expect(result).toEqual({ ok: false, error: 'server_error' });
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    // The account deletion and its USER_DELETE row are after the failing
    // step, so they never run; Prisma rolls back the whole transaction.
    expect(doubles().adminUser.delete).not.toHaveBeenCalled();
    expect(
      doubles().auditLog.create.mock.calls.some(
        (call) => call[0].data.action === 'USER_DELETE'
      )
    ).toBe(false);
  });
});
