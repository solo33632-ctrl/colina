import { beforeEach, describe, expect, it, vi } from 'vitest';

const { machineCount, categoryCount } = vi.hoisted(() => ({
  machineCount: vi.fn(),
  categoryCount: vi.fn(),
}));

vi.mock('@colina/db', () => ({
  prisma: {
    machine: { count: machineCount },
    machineCategory: { count: categoryCount },
  },
}));

import { loadDashboardPublishing } from './dashboard-data';
import {
  PUBLIC_CATEGORY_WHERE,
  PUBLIC_MACHINE_WHERE,
} from './public-visibility';

describe('loadDashboardPublishing', () => {
  beforeEach(() => {
    machineCount.mockReset();
    categoryCount.mockReset();
  });

  it('counts only machines the public site can actually show', async () => {
    machineCount.mockImplementation(async (args?: { where?: unknown }) =>
      args?.where ? 3 : 5
    );
    categoryCount.mockResolvedValue(2);

    await expect(loadDashboardPublishing()).resolves.toEqual({
      totalMachines: 5,
      publishedMachines: 3,
      publishedCategories: 2,
    });

    expect(machineCount).toHaveBeenNthCalledWith(1);
    expect(machineCount).toHaveBeenNthCalledWith(2, {
      where: PUBLIC_MACHINE_WHERE,
    });
    expect(categoryCount).toHaveBeenCalledWith({
      where: PUBLIC_CATEGORY_WHERE,
    });
  });
});
