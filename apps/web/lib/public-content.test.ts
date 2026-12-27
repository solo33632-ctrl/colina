import { describe, expect, it } from 'vitest';
import {
  PUBLIC_CATEGORY_WHERE,
  PUBLIC_MAINTENANCE_CATEGORY_WHERE,
  PUBLIC_MAINTENANCE_SHOWCASE_WHERE,
  PUBLIC_MACHINE_WHERE,
} from './public-content';

// Stage 7b: one definition of what the public may see. Every public query
// imports these constants, so their exact shape is the contract tested here;
// the maintenance rule mirrors apps/admin/lib/public-visibility.ts (tested
// separately in the admin app).
describe('public content predicates', () => {
  it('publishes a category only when it is published', () => {
    expect(PUBLIC_CATEGORY_WHERE).toEqual({ isPublished: true });
  });

  it('publishes catalogue machines only when machine and category are published', () => {
    expect(PUBLIC_MACHINE_WHERE).toEqual({
      isPublished: true,
      category: { isPublished: true },
    });
  });

  it('publishes maintenance categories only when they are published', () => {
    expect(PUBLIC_MAINTENANCE_CATEGORY_WHERE).toEqual({ isPublished: true });
  });

  it('publishes maintenance machines only when both the machine and its category are published', () => {
    expect(PUBLIC_MAINTENANCE_SHOWCASE_WHERE).toEqual({
      isPublished: true,
      category: { is: { isPublished: true } },
    });
  });
});
