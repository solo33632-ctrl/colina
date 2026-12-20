import { routing } from '@/i18n/routing';
import { isPublicPagePath } from './page-views';

// Stage 7a: the on-demand revalidation endpoint's input contract.
//
// apps/web and apps/admin are separate deployments with separate ISR caches.
// The admin's local revalidatePath cannot purge this app, so it calls
// POST /api/revalidate after a committed mutation. Only real public routes
// are accepted, optionally under one of the locale prefixes the pages render
// under, and every route is expanded to the concrete cache paths Next knows.

export const MAX_REVALIDATE_BODY_BYTES = 8 * 1024;
export const MAX_REVALIDATE_PATHS = 50;
export const REVALIDATE_PATH_MAX_LENGTH = 200;

const LOCALES = routing.locales;

function isSafeRawPath(value: unknown): value is string {
  if (typeof value !== 'string') {
    return false;
  }
  if (
    value.length === 0 ||
    value.length > REVALIDATE_PATH_MAX_LENGTH ||
    value !== value.trim() ||
    !value.startsWith('/')
  ) {
    return false;
  }
  if (
    value.includes('?') ||
    value.includes('#') ||
    value.includes('..') ||
    (value.length > 1 && value.endsWith('/'))
  ) {
    return false;
  }
  return true;
}

/**
 * Validates one path from the webhook body and returns the concrete cache
 * paths to revalidate. Unprefixed public routes expand to both locales
 * (`/categories/x` -> `/ar/categories/x`, `/en/categories/x`); a locale
 * prefix narrows it to that locale. Returns `null` for anything outside the
 * public route allowlist.
 */
export function expandRevalidatePath(value: unknown): string[] | null {
  if (!isSafeRawPath(value)) {
    return null;
  }
  if (value === '/') {
    return LOCALES.map((locale) => `/${locale}`);
  }
  // The sitemap is a single unprefixed route, not a locale-prefixed page.
  if (value === '/sitemap.xml') {
    return [value];
  }
  for (const locale of LOCALES) {
    if (value === `/${locale}`) {
      return [`/${locale}`];
    }
    if (value.startsWith(`/${locale}/`)) {
      const unprefixed = value.slice(locale.length + 1);
      return isPublicPagePath(unprefixed) ? [value] : null;
    }
  }
  if (!isPublicPagePath(value)) {
    return null;
  }
  return LOCALES.map((locale) => `/${locale}${value}`);
}

export type ParsedRevalidateBody = {
  cachePaths: string[];
  inputPaths: string[];
};

export function parseRevalidateBody(
  value: unknown
): ParsedRevalidateBody | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return null;
  }
  const paths = (value as { paths?: unknown }).paths;
  if (
    !Array.isArray(paths) ||
    paths.length === 0 ||
    paths.length > MAX_REVALIDATE_PATHS
  ) {
    return null;
  }
  const cachePaths: string[] = [];
  const inputPaths: string[] = [];
  for (const path of paths) {
    const expanded = expandRevalidatePath(path);
    if (!expanded) {
      return null;
    }
    inputPaths.push(path as string);
    for (const cachePath of expanded) {
      if (!cachePaths.includes(cachePath)) {
        cachePaths.push(cachePath);
      }
    }
  }
  return { cachePaths, inputPaths };
}
