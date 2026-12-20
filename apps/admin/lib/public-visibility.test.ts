import { describe, expect, it } from 'vitest';
import {
  PUBLIC_CATEGORY_WHERE,
  PUBLIC_MACHINE_WHERE,
  isPubliclyVisibleCategory,
  isPubliclyVisibleMachine,
} from './public-visibility';

// Stage 7a: mirrors apps/web/lib/public-content.ts so the admin never calls a
// draft-category machine "published" when the public site hides it.
describe('public visibility predicates', () => {
  it('matches the public web query predicates', () => {
    expect(PUBLIC_CATEGORY_WHERE).toEqual({ isPublished: true });
    expect(PUBLIC_MACHINE_WHERE).toEqual({
      isPublished: true,
      category: { isPublished: true },
    });
  });

  it('requires both the machine and its category to be published', () => {
    expect(
      isPubliclyVisibleMachine({
        isPublished: true,
        category: { isPublished: true },
      })
    ).toBe(true);
    expect(
      isPubliclyVisibleMachine({
        isPublished: true,
        category: { isPublished: false },
      })
    ).toBe(false);
    expect(
      isPubliclyVisibleMachine({
        isPublished: false,
        category: { isPublished: true },
      })
    ).toBe(false);
    expect(
      isPubliclyVisibleMachine({
        isPublished: false,
        category: { isPublished: false },
      })
    ).toBe(false);
  });

  it('keeps category visibility to isPublished', () => {
    expect(isPubliclyVisibleCategory({ isPublished: true })).toBe(true);
    expect(isPubliclyVisibleCategory({ isPublished: false })).toBe(false);
  });
});
