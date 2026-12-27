import { describe, expect, it } from 'vitest';
import {
  PUBLIC_CATEGORY_WHERE,
  PUBLIC_MAINTENANCE_CATEGORY_WHERE,
  PUBLIC_MAINTENANCE_SHOWCASE_WHERE,
  PUBLIC_MACHINE_WHERE,
  isPubliclyVisibleCategory,
  isPubliclyVisibleMachine,
  isPubliclyVisibleMaintenanceCategory,
  isPubliclyVisibleMaintenanceShowcase,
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

  it('mirrors the maintenance rules: published line and published line for each machine', () => {
    expect(PUBLIC_MAINTENANCE_CATEGORY_WHERE).toEqual({ isPublished: true });
    expect(PUBLIC_MAINTENANCE_SHOWCASE_WHERE).toEqual({
      isPublished: true,
      category: { is: { isPublished: true } },
    });
    expect(
      isPubliclyVisibleMaintenanceCategory({ isPublished: true })
    ).toBe(true);
    expect(
      isPubliclyVisibleMaintenanceCategory({ isPublished: false })
    ).toBe(false);
    expect(
      isPubliclyVisibleMaintenanceShowcase({
        isPublished: true,
        category: { isPublished: true },
      })
    ).toBe(true);
    expect(
      isPubliclyVisibleMaintenanceShowcase({
        isPublished: true,
        category: { isPublished: false },
      })
    ).toBe(false);
    expect(
      isPubliclyVisibleMaintenanceShowcase({
        isPublished: false,
        category: { isPublished: true },
      })
    ).toBe(false);
    expect(
      isPubliclyVisibleMaintenanceShowcase({
        isPublished: true,
        category: null,
      })
    ).toBe(false);
  });
});
