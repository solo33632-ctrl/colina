import { describe, expect, it } from 'vitest';
import {
  MAX_REVALIDATE_BODY_BYTES,
  MAX_REVALIDATE_PATHS,
  REVALIDATE_PATH_MAX_LENGTH,
  expandRevalidatePath,
  parseRevalidateBody,
} from './revalidate';

describe('expandRevalidatePath', () => {
  it('expands an unprefixed public path to both locales', () => {
    expect(expandRevalidatePath('/categories/production-lines')).toEqual([
      '/ar/categories/production-lines',
      '/en/categories/production-lines',
    ]);
    expect(expandRevalidatePath('/machines')).toEqual([
      '/ar/machines',
      '/en/machines',
    ]);
    expect(expandRevalidatePath('/')).toEqual(['/ar', '/en']);
  });

  it('accepts the unprefixed sitemap route without locale expansion', () => {
    expect(expandRevalidatePath('/sitemap.xml')).toEqual(['/sitemap.xml']);
    expect(expandRevalidatePath('/ar/sitemap.xml')).toBeNull();
    expect(expandRevalidatePath('/en/sitemap.xml')).toBeNull();
  });

  it('narrows a locale-prefixed path to that locale only', () => {
    expect(expandRevalidatePath('/ar/machines/belt-500')).toEqual([
      '/ar/machines/belt-500',
    ]);
    expect(expandRevalidatePath('/en')).toEqual(['/en']);
    expect(expandRevalidatePath('/ar')).toEqual(['/ar']);
    expect(expandRevalidatePath('/en/categories')).toEqual(['/en/categories']);
  });

  it('rejects paths outside the public route allowlist', () => {
    for (const path of [
      '',
      'categories',
      '/admin',
      '/api/contact',
      '/ar/api/revalidate',
      '/en/admin',
      '/_next/static/chunks/main.js',
      '/categories/production-lines/extra',
      '/maintenance/line/machine/extra',
      '/about/extra',
      '/categories/UPPER',
      '/categories?draft=1',
      '/categories#top',
      '/categories/../admin',
      '/categories/',
      '/ar/',
      ' /categories',
      '/categories ',
      '/' + 'a'.repeat(REVALIDATE_PATH_MAX_LENGTH),
      null,
      undefined,
      123,
      ['/categories'],
    ]) {
      expect(expandRevalidatePath(path), String(path)).toBeNull();
    }
  });

  it('exposes the documented body limit and path cap', () => {
    expect(MAX_REVALIDATE_BODY_BYTES).toBe(8 * 1024);
    expect(MAX_REVALIDATE_PATHS).toBe(50);
    expect(REVALIDATE_PATH_MAX_LENGTH).toBe(200);
  });
});

describe('parseRevalidateBody', () => {
  it('parses a valid body and dedupes expanded cache paths', () => {
    expect(
      parseRevalidateBody({
        paths: ['/', '/ar', '/categories', '/en/categories'],
      })
    ).toEqual({
      inputPaths: ['/', '/ar', '/categories', '/en/categories'],
      cachePaths: ['/ar', '/en', '/ar/categories', '/en/categories'],
    });
  });

  it('accepts up to the path cap', () => {
    const paths = Array.from(
      { length: MAX_REVALIDATE_PATHS },
      (_, index) => `/categories/category-${index}`
    );
    expect(parseRevalidateBody({ paths })?.inputPaths).toHaveLength(
      MAX_REVALIDATE_PATHS
    );
  });

  it('rejects the whole batch when one path is invalid', () => {
    expect(
      parseRevalidateBody({ paths: ['/categories/ok', '/admin'] })
    ).toBeNull();
  });

  it('rejects empty, oversized and malformed bodies', () => {
    expect(parseRevalidateBody(null)).toBeNull();
    expect(parseRevalidateBody([])).toBeNull();
    expect(parseRevalidateBody({})).toBeNull();
    expect(parseRevalidateBody({ paths: 'categories' })).toBeNull();
    expect(parseRevalidateBody({ paths: [] })).toBeNull();
    expect(
      parseRevalidateBody({
        paths: Array.from(
          { length: MAX_REVALIDATE_PATHS + 1 },
          (_, index) => `/categories/category-${index}`
        ),
      })
    ).toBeNull();
  });
});
