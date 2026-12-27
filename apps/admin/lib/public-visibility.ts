import type { Prisma } from '@colina/db';

// Stage 7a: the admin's mirror of apps/web/lib/public-content.ts.
//
// apps/admin and apps/web are separate apps, so this predicate is repeated
// here rather than imported across the deployment boundary. Keep it identical
// to the public one: a machine is public only when it and its category are
// both published. Dashboard counts and the machines list must use this same
// rule so the admin never calls hidden content "published".
export const PUBLIC_CATEGORY_WHERE = {
  isPublished: true,
} satisfies Prisma.MachineCategoryWhereInput;

export const PUBLIC_MACHINE_WHERE = {
  isPublished: true,
  category: { isPublished: true },
} satisfies Prisma.MachineWhereInput;

export function isPubliclyVisibleCategory(category: {
  isPublished: boolean;
}): boolean {
  return category.isPublished;
}

export function isPubliclyVisibleMachine(machine: {
  isPublished: boolean;
  category: { isPublished: boolean };
}): boolean {
  return machine.isPublished && machine.category.isPublished;
}

// Stage 7b: the maintenance mirror of the predicates above. A maintenance
// line is public when published; a maintenance machine is public only when it
// and its line are both published (an orphan with no line stays hidden).
export const PUBLIC_MAINTENANCE_CATEGORY_WHERE = {
  isPublished: true,
} satisfies Prisma.MaintenanceCategoryWhereInput;

export const PUBLIC_MAINTENANCE_SHOWCASE_WHERE = {
  isPublished: true,
  category: { is: { isPublished: true } },
} satisfies Prisma.MaintenanceShowcaseWhereInput;

export function isPubliclyVisibleMaintenanceCategory(category: {
  isPublished: boolean;
}): boolean {
  return category.isPublished;
}

export function isPubliclyVisibleMaintenanceShowcase(showcase: {
  isPublished: boolean;
  category: { isPublished: boolean } | null;
}): boolean {
  return showcase.isPublished && showcase.category?.isPublished === true;
}
