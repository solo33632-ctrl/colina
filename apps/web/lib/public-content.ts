import type { Prisma } from '@colina/db';

// Stage 4e: one definition of "the public may see this".
//
// A machine is public only when its own draft flag is true AND the category it
// belongs to is public too: an editor's new machine can be published by an
// admin while its category is still awaiting review, and it must stay hidden.
// Every public query (lists, detail pages, related machines, sitemap, metadata
// and static params) reads these constants so none of them can drift.
export const PUBLIC_CATEGORY_WHERE = {
  isPublished: true,
} satisfies Prisma.MachineCategoryWhereInput;

export const PUBLIC_MACHINE_WHERE = {
  isPublished: true,
  category: { isPublished: true },
} satisfies Prisma.MachineWhereInput;

// Stage 7b: the same rule for the maintenance section. A maintenance line is
// public only when published; a maintenance machine is public only when it and
// the line it belongs to are both published (an orphan with no line is hidden).
export const PUBLIC_MAINTENANCE_CATEGORY_WHERE = {
  isPublished: true,
} satisfies Prisma.MaintenanceCategoryWhereInput;

export const PUBLIC_MAINTENANCE_SHOWCASE_WHERE = {
  isPublished: true,
  category: { is: { isPublished: true } },
} satisfies Prisma.MaintenanceShowcaseWhereInput;
