import { prisma } from '@colina/db';
import type { PageLabel, TrafficTopPage } from './insights-traffic';
import { isLikelyId } from './insights-chart';

// Friendly names for the top-pages list.
//
// The path alone is not a title: `/machines/colina-pack-s` should read
// "Machine — Pack S" and `/maintenance/line-a/<cuid>` must never expose the
// request id. This module resolves the readable slugs in one batched read-only
// lookup per entity type (all on unique, indexed `slug` columns) and leaves
// everything else to the pure fallback in `applyPageNames`.

type Locale = 'ar' | 'en';

type NamedRow = { slug: string; nameAr: string; nameEn: string };

function segments(path: string): string[] {
  const clean = path.split(/[?#]/, 1)[0];
  return clean.split('/').filter(Boolean);
}

function nameFor(row: NamedRow, locale: Locale): string {
  return locale === 'ar' ? row.nameAr : row.nameEn;
}

/** Collects the unique readable slugs a set of top pages needs. */
export function pageLookupSlugs(pages: TrafficTopPage[]): {
  machines: string[];
  categories: string[];
  maintenance: string[];
} {
  const machines = new Set<string>();
  const categories = new Set<string>();
  const maintenance = new Set<string>();

  for (const page of pages) {
    const parts = segments(page.path);
    const detail = parts[1];
    if (!detail || isLikelyId(detail)) {
      continue;
    }
    switch (parts[0]) {
      case 'machines':
        machines.add(detail);
        break;
      case 'categories':
        categories.add(detail);
        break;
      case 'maintenance':
        maintenance.add(detail);
        break;
      default:
        break;
    }
  }

  return {
    machines: [...machines],
    categories: [...categories],
    maintenance: [...maintenance],
  };
}

/**
 * One batched lookup per entity type; the maps are keyed by stored path so
 * the pure merge below never has to guess which slug belongs to which route.
 */
export async function loadPageNames(
  pages: TrafficTopPage[],
  locale: Locale
): Promise<Map<string, string>> {
  const slugs = pageLookupSlugs(pages);
  const [machines, categories, maintenance] = await Promise.all([
    slugs.machines.length > 0
      ? prisma.machine.findMany({
          where: { slug: { in: slugs.machines } },
          select: { slug: true, nameAr: true, nameEn: true },
        })
      : [],
    slugs.categories.length > 0
      ? prisma.machineCategory.findMany({
          where: { slug: { in: slugs.categories } },
          select: { slug: true, nameAr: true, nameEn: true },
        })
      : [],
    slugs.maintenance.length > 0
      ? prisma.maintenanceCategory.findMany({
          where: { slug: { in: slugs.maintenance } },
          select: { slug: true, nameAr: true, nameEn: true },
        })
      : [],
  ]);

  const names = new Map<string, string>();
  for (const page of pages) {
    const parts = segments(page.path);
    const detail = parts[1];
    if (!detail) {
      continue;
    }
    const rows: NamedRow[] =
      parts[0] === 'machines'
        ? machines
        : parts[0] === 'categories'
          ? categories
          : parts[0] === 'maintenance'
            ? maintenance
            : [];
    const row = rows.find((candidate) => candidate.slug === detail);
    if (row) {
      names.set(page.path, nameFor(row, locale));
    }
  }
  return names;
}

const GENERIC_KEYS = {
  machine: 'machinePage',
  category: 'categoryPage',
  maintenanceCategory: 'maintenanceCategoryPage',
  maintenanceRequest: 'maintenanceRequestPage',
} as const satisfies Partial<Record<PageLabel['key'], PageLabel['key']>>;

/**
 * Merges looked-up names into the pure labels. A known entity whose row has
 * gone away becomes its generic type label rather than falling back to a
 * slug or cuid; unknown routes are rendered from the path itself by the UI.
 */
export function applyPageNames(
  pages: TrafficTopPage[],
  names: Map<string, string>
): TrafficTopPage[] {
  return pages.map((page) => {
    if (!page.label.name) {
      return page;
    }
    const resolved = names.get(page.path);
    if (resolved) {
      return { ...page, label: { ...page.label, name: resolved } };
    }
    const generic = GENERIC_KEYS[page.label.key as keyof typeof GENERIC_KEYS];
    return generic
      ? { ...page, label: { key: generic } }
      : { ...page, label: { key: 'unknown' } };
  });
}
