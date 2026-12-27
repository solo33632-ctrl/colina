import type { MetadataRoute } from 'next';
import { prisma } from '@colina/db';
import { getPathname } from '@/i18n/navigation';
import { routing } from '@/i18n/routing';
import {
  PUBLIC_CATEGORY_WHERE,
  PUBLIC_MAINTENANCE_CATEGORY_WHERE,
  PUBLIC_MAINTENANCE_SHOWCASE_WHERE,
  PUBLIC_MACHINE_WHERE,
} from '@/lib/public-content';
import { getBaseUrl } from '@/lib/seo';

type Locale = (typeof routing.locales)[number];

const STATIC_PATHS = [
  '/',
  '/about',
  '/categories',
  // The catalogue listing. Its filtered views are the same URL with a
  // `?category=` query, which a sitemap must not list, so only the unfiltered
  // entry belongs here — the chips on the page reach every other view.
  '/machines',
  '/maintenance',
  '/services',
  '/partners',
  '/agents',
  '/contact',
  '/privacy',
] as const;

async function alternatesFor(
  href: string,
  base: string
): Promise<Record<string, string>> {
  const languages: Record<string, string> = {};
  for (const locale of routing.locales) {
    languages[locale] = base + (await getPathname({ locale, href }));
  }
  languages['x-default'] =
    base + (await getPathname({ locale: routing.defaultLocale, href }));
  return languages;
}

// Sitemap covering every static route plus every category/machine detail
// page, in both locales, with per-URL hreflang alternates (next-intl's
// documented sitemap pattern). DB-driven: runs at build time and refreshes
// hourly so a newly published item does not wait for the next deploy.
// lastModified: content timestamps where they exist, build time for
// static copy. changeFrequency: weekly for entry points that aggregate
// changing content, monthly for the rest.
export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = getBaseUrl();
  const now = new Date();
  const [categories, machines, maintenanceLines, maintenanceItems] =
    await Promise.all([
      prisma.machineCategory.findMany({
        where: PUBLIC_CATEGORY_WHERE,
        select: { slug: true, updatedAt: true },
      }),
      prisma.machine.findMany({
        where: PUBLIC_MACHINE_WHERE,
        select: { slug: true, updatedAt: true },
      }),
      prisma.maintenanceCategory.findMany({
        where: PUBLIC_MAINTENANCE_CATEGORY_WHERE,
        select: { slug: true, updatedAt: true },
      }),
      // Orphans have no public page, and a draft item or an item in a draft
      // line is hidden from the public site, so neither has a sitemap entry.
      // The line slug comes from the relation, which is also the URL segment.
      prisma.maintenanceShowcase.findMany({
        where: {
          ...PUBLIC_MAINTENANCE_SHOWCASE_WHERE,
          categoryId: { not: null },
        },
        select: {
          id: true,
          updatedAt: true,
          category: { select: { slug: true } },
        },
      }),
    ]);

  const entries: MetadataRoute.Sitemap = [];

  for (const locale of routing.locales as readonly Locale[]) {
    for (const path of STATIC_PATHS) {
      entries.push({
        url: base + (await getPathname({ locale, href: path })),
        lastModified: now,
        changeFrequency: path === '/' ? 'weekly' : 'monthly',
        alternates: { languages: await alternatesFor(path, base) },
      });
    }
    for (const category of categories) {
      const href = `/categories/${category.slug}`;
      entries.push({
        url: base + (await getPathname({ locale, href })),
        lastModified: category.updatedAt,
        changeFrequency: 'weekly',
        alternates: { languages: await alternatesFor(href, base) },
      });
    }
    for (const machine of machines) {
      const href = `/machines/${machine.slug}`;
      entries.push({
        url: base + (await getPathname({ locale, href })),
        lastModified: machine.updatedAt,
        changeFrequency: 'monthly',
        alternates: { languages: await alternatesFor(href, base) },
      });
    }
    for (const line of maintenanceLines) {
      const href = `/maintenance/${line.slug}`;
      entries.push({
        url: base + (await getPathname({ locale, href })),
        lastModified: line.updatedAt,
        changeFrequency: 'weekly',
        alternates: { languages: await alternatesFor(href, base) },
      });
    }
    for (const item of maintenanceItems) {
      if (!item.category) continue;
      const href = `/maintenance/${item.category.slug}/${item.id}`;
      entries.push({
        url: base + (await getPathname({ locale, href })),
        lastModified: item.updatedAt,
        changeFrequency: 'monthly',
        alternates: { languages: await alternatesFor(href, base) },
      });
    }
  }

  return entries;
}
