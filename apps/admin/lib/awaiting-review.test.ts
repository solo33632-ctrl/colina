import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  machineCount,
  categoryCount,
  maintenanceCategoryCount,
  maintenanceShowcaseCount,
} = vi.hoisted(() => ({
  machineCount: vi.fn(),
  categoryCount: vi.fn(),
  maintenanceCategoryCount: vi.fn(),
  maintenanceShowcaseCount: vi.fn(),
}));

vi.mock('@colina/db', () => ({
  prisma: {
    machine: { count: machineCount },
    machineCategory: { count: categoryCount },
    maintenanceCategory: { count: maintenanceCategoryCount },
    maintenanceShowcase: { count: maintenanceShowcaseCount },
  },
}));

import {
  AWAITING_REVIEW,
  awaitingReviewWhere,
  countAwaitingReview,
  isAwaitingReview,
} from './awaiting-review';

describe('awaiting review predicate', () => {
  it('is one shared Prisma predicate for every content kind', () => {
    expect(AWAITING_REVIEW).toBe('awaiting-review');
    expect(awaitingReviewWhere).toEqual({
      isPublished: false,
      createdBy: { role: 'EDITOR' },
    });
  });

  it('matches in-memory rows only when unpublished and created by an editor', () => {
    expect(
      isAwaitingReview({
        isPublished: false,
        createdBy: { role: 'EDITOR' },
      })
    ).toBe(true);
    expect(
      isAwaitingReview({
        isPublished: true,
        createdBy: { role: 'EDITOR' },
      })
    ).toBe(false);
    expect(
      isAwaitingReview({
        isPublished: false,
        createdBy: { role: 'SUPER_ADMIN' },
      })
    ).toBe(false);
    expect(isAwaitingReview({ isPublished: false, createdBy: null })).toBe(
      false
    );
  });
});

describe('countAwaitingReview', () => {
  beforeEach(() => {
    machineCount.mockReset();
    categoryCount.mockReset();
    maintenanceCategoryCount.mockReset();
    maintenanceShowcaseCount.mockReset();
  });

  it('counts all four kinds with the same predicate and returns their total', async () => {
    machineCount.mockResolvedValue(2);
    categoryCount.mockResolvedValue(1);
    maintenanceCategoryCount.mockResolvedValue(3);
    maintenanceShowcaseCount.mockResolvedValue(4);

    await expect(countAwaitingReview()).resolves.toEqual({
      machines: 2,
      categories: 1,
      maintenanceCategories: 3,
      maintenanceShowcases: 4,
      total: 10,
    });

    for (const count of [
      machineCount,
      categoryCount,
      maintenanceCategoryCount,
      maintenanceShowcaseCount,
    ]) {
      expect(count).toHaveBeenCalledTimes(1);
      expect(count).toHaveBeenCalledWith({ where: awaitingReviewWhere });
    }
  });
});
