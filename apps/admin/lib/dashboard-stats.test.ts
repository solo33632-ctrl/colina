import { describe, expect, it } from 'vitest';
import {
  dashboardDelta,
  machineSlugFromPath,
  mergeLatestRequests,
  ratioPercent,
  statusBreakdown,
  topMachinePaths,
} from './dashboard-stats';

describe('dashboardDelta', () => {
  it('reports a real increase or decrease with one decimal place', () => {
    expect(dashboardDelta(125, 100)).toEqual({
      direction: 'up',
      percent: 25,
    });
    expect(dashboardDelta(75, 100)).toEqual({
      direction: 'down',
      percent: 25,
    });
    expect(dashboardDelta(5, 2)).toEqual({ direction: 'up', percent: 150 });
    expect(dashboardDelta(1, 3)).toEqual({
      direction: 'down',
      percent: 66.7,
    });
  });

  it('treats equal totals as a real zero change', () => {
    expect(dashboardDelta(7, 7)).toEqual({ direction: 'same', percent: 0 });
    expect(dashboardDelta(0, 0)).toEqual({ direction: 'same', percent: 0 });
  });

  it('never invents -100% when the previous period is empty', () => {
    expect(dashboardDelta(3, 0)).toEqual({ direction: 'none' });
    expect(dashboardDelta(0, 3)).toEqual({ direction: 'down', percent: 100 });
  });

  it('refuses non-finite input rather than rendering NaN', () => {
    expect(dashboardDelta(Number.NaN, 2)).toEqual({ direction: 'none' });
    expect(dashboardDelta(2, Number.POSITIVE_INFINITY)).toEqual({
      direction: 'none',
    });
  });
});

describe('ratioPercent', () => {
  it('returns a one-decimal 0-100 share', () => {
    expect(ratioPercent(1, 3)).toBe(33.3);
    expect(ratioPercent(3, 4)).toBe(75);
    expect(ratioPercent(0, 0)).toBe(0);
    expect(ratioPercent(10, 0)).toBe(0);
    expect(ratioPercent(10, 10)).toBe(100);
  });

  it('clamps an impossible numerator instead of showing over 100%', () => {
    expect(ratioPercent(20, 10)).toBe(100);
    expect(ratioPercent(-2, 10)).toBe(0);
  });
});

describe('statusBreakdown', () => {
  it('keeps every stored status, including quiet ones', () => {
    const breakdown = statusBreakdown({
      NEW: 2,
      IN_PROGRESS: 1,
      RESOLVED: 2,
    });
    expect(breakdown.total).toBe(5);
    expect(breakdown.rows).toEqual([
      { status: 'NEW', total: 2, share: 40 },
      { status: 'IN_PROGRESS', total: 1, share: 20 },
      { status: 'RESOLVED', total: 2, share: 40 },
    ]);
  });

  it('handles an empty window without dividing by zero', () => {
    const breakdown = statusBreakdown({});
    expect(breakdown.total).toBe(0);
    expect(breakdown.rows).toHaveLength(3);
    expect(breakdown.rows.every((row) => row.share === 0)).toBe(true);
  });
});

describe('machineSlugFromPath', () => {
  it('accepts exactly one machine detail segment', () => {
    expect(machineSlugFromPath('/machines/colina-pack-s')).toBe(
      'colina-pack-s'
    );
    expect(machineSlugFromPath('/machines/colina-pack-s?from=home')).toBe(
      'colina-pack-s'
    );
  });

  it('rejects the list page, empty slugs and deeper routes', () => {
    for (const path of [
      '/',
      '/machines',
      '/machines/',
      '/machines/a/edit',
      '/categories/colina-pack-s',
    ]) {
      expect(machineSlugFromPath(path), path).toBeNull();
    }
  });
});

describe('topMachinePaths', () => {
  it('folds duplicate paths, drops non-machine and zero rows, and ranks', () => {
    expect(
      topMachinePaths([
        { path: '/machines/b', total: 10 },
        { path: '/machines/a', total: 10 },
        { path: '/machines/a', total: 5 },
        { path: '/', total: 500 },
        { path: '/machines/zero', total: 0 },
      ])
    ).toEqual([
      { slug: 'a', total: 15 },
      { slug: 'b', total: 10 },
    ]);
  });

  it('breaks ties by slug and honours the limit', () => {
    expect(
      topMachinePaths(
        [
          { path: '/machines/c', total: 1 },
          { path: '/machines/a', total: 1 },
          { path: '/machines/b', total: 1 },
        ],
        2
      )
    ).toEqual([
      { slug: 'a', total: 1 },
      { slug: 'b', total: 1 },
    ]);
  });
});

describe('mergeLatestRequests', () => {
  const contact = (id: string, at: string) => ({
    id,
    name: `Contact ${id}`,
    status: 'NEW',
    createdAt: new Date(at),
  });
  const request = (id: string, at: string, machineModel: string | null) => ({
    id,
    name: `Request ${id}`,
    status: 'IN_PROGRESS',
    createdAt: new Date(at),
    machineModel,
  });

  it('merges both inboxes newest-first and keeps the machine subject', () => {
    const rows = mergeLatestRequests(
      [contact('c1', '2026-12-01T09:00:00Z')],
      [
        request('m1', '2026-12-03T09:00:00Z', 'Colina Pack S'),
        request('m2', '2026-12-02T09:00:00Z', null),
      ]
    );

    expect(rows.map((row) => row.id)).toEqual(['m1', 'm2', 'c1']);
    expect(rows.map((row) => row.kind)).toEqual([
      'maintenance',
      'maintenance',
      'contact',
    ]);
    expect(rows[0].machineModel).toBe('Colina Pack S');
    expect(rows[2].machineModel).toBeNull();
  });

  it('limits after the merge, not per table', () => {
    const rows = mergeLatestRequests(
      [contact('c1', '2026-12-01T09:00:00Z')],
      [request('m1', '2026-12-03T09:00:00Z', null)],
      1
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe('m1');
  });

  it('is stable when two rows share a timestamp', () => {
    const rows = mergeLatestRequests(
      [contact('b', '2026-12-01T09:00:00Z')],
      [request('a', '2026-12-01T09:00:00Z', null)]
    );
    expect(rows.map((row) => row.id)).toEqual(['b', 'a']);
  });
});
