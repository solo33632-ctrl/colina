import { prisma } from '@colina/db';

// Stage 5d: the editor-owned content shown in the delete-account dialog and on
// the per-user activity page. Two queries cover every editor on the users
// page; ownership is keyed by `createdById` so rows whose creator changed are
// simply absent from the list the dialog can send back.

export type EditorMachineImage = {
  id: string;
  url: string;
};

export type EditorMachine = {
  id: string;
  nameEn: string;
  nameAr: string;
  isPublished: boolean;
  images: EditorMachineImage[];
};

export type EditorCategoryMachine = {
  id: string;
  createdById: string | null;
};

export type EditorCategory = {
  id: string;
  nameEn: string;
  nameAr: string;
  isPublished: boolean;
  image: string | null;
  machines: EditorCategoryMachine[];
};

export type EditorContent = {
  machines: EditorMachine[];
  categories: EditorCategory[];
};

export const EMPTY_EDITOR_CONTENT: EditorContent = {
  machines: [],
  categories: [],
};

export async function getEditorContentByOwner(
  ownerIds: string[]
): Promise<Map<string, EditorContent>> {
  const byOwner = new Map<string, EditorContent>();
  const uniqueOwnerIds = [...new Set(ownerIds)];
  for (const ownerId of uniqueOwnerIds) {
    byOwner.set(ownerId, { machines: [], categories: [] });
  }
  if (uniqueOwnerIds.length === 0) {
    return byOwner;
  }

  const [machines, categories] = await Promise.all([
    prisma.machine.findMany({
      where: { createdById: { in: uniqueOwnerIds } },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        createdById: true,
        nameEn: true,
        nameAr: true,
        isPublished: true,
        images: {
          orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
          select: { id: true, url: true },
        },
      },
    }),
    prisma.machineCategory.findMany({
      where: { createdById: { in: uniqueOwnerIds } },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        createdById: true,
        nameEn: true,
        nameAr: true,
        isPublished: true,
        image: true,
        machines: {
          orderBy: { createdAt: 'asc' },
          select: { id: true, createdById: true },
        },
      },
    }),
  ]);

  for (const row of machines) {
    if (!row.createdById) {
      continue;
    }
    byOwner.get(row.createdById)?.machines.push({
      id: row.id,
      nameEn: row.nameEn,
      nameAr: row.nameAr,
      isPublished: row.isPublished,
      images: row.images,
    });
  }
  for (const row of categories) {
    if (!row.createdById) {
      continue;
    }
    byOwner.get(row.createdById)?.categories.push({
      id: row.id,
      nameEn: row.nameEn,
      nameAr: row.nameAr,
      isPublished: row.isPublished,
      image: row.image,
      machines: row.machines,
    });
  }

  return byOwner;
}
