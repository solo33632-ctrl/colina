import { describe, expect, it } from 'vitest';
import type { TrafficTopPage } from './insights-traffic';
import { pageLabel } from './insights-traffic';
import { applyPageNames, pageLookupSlugs } from './insights-page-names';

function page(path: string, total = 1): TrafficTopPage {
  return { path, label: pageLabel(path), total, share: 10 };
}

describe('pageLookupSlugs', () => {
  it('collects readable slugs per entity and ignores ids and static pages', () => {
    const slugs = pageLookupSlugs([
      page('/machines/pack-s'),
      page('/machines/pack-s'),
      page('/machines/cmv7304c80002qn42zh5jj2u0'),
      page('/categories/lines'),
      page('/maintenance/lines'),
      page('/maintenance/lines/cmv7304c80002qn42zh5jj2u1'),
      page('/'),
      page('/about'),
    ]);
    expect(slugs).toEqual({
      machines: ['pack-s'],
      categories: ['lines'],
      maintenance: ['lines'],
    });
  });
});

describe('applyPageNames', () => {
  it('replaces readable slugs with the localized names', () => {
    const pages = [
      page('/machines/pack-s'),
      page('/categories/lines'),
      page('/maintenance/lines'),
      page('/maintenance/lines/cmv7304c80002qn42zh5jj2u1'),
    ];
    const names = new Map([
      ['/machines/pack-s', 'Pack S'],
      ['/categories/lines', 'Production lines'],
      ['/maintenance/lines', 'Lines'],
      ['/maintenance/lines/cmv7304c80002qn42zh5jj2u1', 'Lines'],
    ]);
    expect(applyPageNames(pages, names).map((item) => item.label)).toEqual([
      { key: 'machine', name: 'Pack S' },
      { key: 'category', name: 'Production lines' },
      { key: 'maintenanceCategory', name: 'Lines' },
      { key: 'maintenanceRequest', name: 'Lines' },
    ]);
  });

  it('drops a vanished entity to a generic type, never an id', () => {
    const pages = [
      page('/machines/gone'),
      page('/categories/gone'),
      page('/maintenance/gone'),
      page('/maintenance/gone/cmv7304c80002qn42zh5jj2u1'),
    ];
    expect(applyPageNames(pages, new Map()).map((item) => item.label)).toEqual([
      { key: 'machinePage' },
      { key: 'categoryPage' },
      { key: 'maintenanceCategoryPage' },
      { key: 'maintenanceRequestPage' },
    ]);
  });

  it('leaves static and unknown routes untouched', () => {
    const pages = [page('/'), page('/about'), page('/another-page')];
    expect(applyPageNames(pages, new Map())).toEqual(pages);
  });
});
