import { describe, expect, it } from 'vitest';
import {
  areaPath,
  barLayout,
  isLikelyId,
  isLocalMaskedSource,
  labelIndices,
  linePath,
  niceScale,
  previousMuchHigher,
  smoothAreaPath,
  smoothLinePath,
} from './insights-chart';

describe('niceScale', () => {
  it('starts at zero and always covers the requested maximum', () => {
    for (const max of [1, 3, 7, 9, 42, 99, 100, 450, 1234]) {
      const scale = niceScale(max);
      expect(scale.ticks[0]).toBe(0);
      expect(scale.max).toBeGreaterThanOrEqual(max);
      expect(scale.ticks.at(-1)).toBe(scale.max);
    }
  });

  it('uses 4 to 6 whole-number ticks, so a small value is never a bulge', () => {
    for (const max of [1, 2, 7, 9, 42, 99, 450]) {
      const scale = niceScale(max);
      expect(scale.ticks.length).toBeGreaterThanOrEqual(4);
      expect(scale.ticks.length).toBeLessThanOrEqual(6);
      for (const tick of scale.ticks) {
        expect(Number.isInteger(tick)).toBe(true);
      }
    }
  });

  it('keeps a shared scale when the previous series is far higher', () => {
    const current = [1, 2, 3];
    const previous = [400, 500, 600];
    const scale = niceScale(Math.max(...current, ...previous));
    expect(scale.max).toBeGreaterThanOrEqual(600);
    expect(scale.ticks).toContain(600);
  });
});

describe('labelIndices', () => {
  it('labels every day in a week', () => {
    expect(labelIndices(7)).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });

  it('uses 5-7 evenly spaced labels on a long window', () => {
    for (const count of [30, 90]) {
      const indices = labelIndices(count);
      expect(indices.length).toBeGreaterThanOrEqual(5);
      expect(indices.length).toBeLessThanOrEqual(7);
      expect(indices[0]).toBe(0);
      expect(indices.at(-1)).toBe(count - 1);
      const gaps = indices
        .slice(1)
        .map((index, position) => index - indices[position]);
      expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThanOrEqual(1);
    }
  });

  it('handles empty and single-point series', () => {
    expect(labelIndices(0)).toEqual([]);
    expect(labelIndices(1)).toEqual([0]);
  });
});

describe('linePath / areaPath', () => {
  it('builds a polyline and a closed area down to the baseline', () => {
    const points = [
      { x: 0, y: 10 },
      { x: 10, y: 5 },
      { x: 20, y: 0 },
    ];
    expect(linePath(points)).toBe('M0 10 L10 5 L20 0');
    expect(areaPath(points, 20)).toBe('M0 20 L0 10 L10 5 L20 0 L20 20 Z');
  });

  it('does not fabricate an area from a single point', () => {
    expect(linePath([{ x: 5, y: 5 }])).toBe('M5 5');
    expect(areaPath([{ x: 5, y: 5 }], 10)).toBe('');
  });
});

describe('smoothLinePath / smoothAreaPath', () => {
  it('turns each segment into a horizontal-tangent cubic curve', () => {
    const points = [
      { x: 0, y: 10 },
      { x: 10, y: 5 },
      { x: 20, y: 0 },
    ];
    expect(smoothLinePath(points)).toBe('M0 10 C5 10 5 5 10 5 C15 5 15 0 20 0');
    expect(smoothAreaPath(points, 20)).toBe(
      'M0 20 L0 10 C5 10 5 5 10 5 C15 5 15 0 20 0 L20 20 Z'
    );
  });

  it('keeps the single-point and empty behaviour of the polyline', () => {
    expect(smoothLinePath([])).toBe('');
    expect(smoothLinePath([{ x: 5, y: 5 }])).toBe('M5 5');
    expect(smoothAreaPath([], 10)).toBe('');
    expect(smoothAreaPath([{ x: 5, y: 5 }], 10)).toBe('');
  });
});

describe('barLayout', () => {
  it('caps a single day bar and centres it in its slot', () => {
    const layout = barLayout(600, 1, 28);
    expect(layout.width).toBe(28);
    expect(layout.band).toBe(600);
    expect(layout.offset).toBe(286);
    expect(layout.x(0)).toBe(286);
  });

  it('keeps narrow bars when many days share the plot', () => {
    const layout = barLayout(600, 90, 28);
    expect(layout.width).toBeLessThan(28);
    expect(layout.width).toBeGreaterThanOrEqual(2);
    expect(layout.x(1) - layout.x(0)).toBeCloseTo(layout.band, 1);
  });
});

describe('previousMuchHigher', () => {
  it('flags only a genuinely dwarfing previous period', () => {
    expect(previousMuchHigher(10, 40)).toBe(false);
    expect(previousMuchHigher(10, 51)).toBe(true);
    expect(previousMuchHigher(0, 10)).toBe(true);
    expect(previousMuchHigher(0, 0)).toBe(false);
  });
});

describe('isLikelyId', () => {
  it('recognises cuids, hex ids and long random tokens', () => {
    expect(isLikelyId('cmv7304c80002qn42zh5jj2u0')).toBe(true);
    expect(isLikelyId('0123456789abcdef01234567')).toBe(true);
    expect(isLikelyId('aB3dE6gH9jK2mN5pQ8sT1vW4')).toBe(true);
  });

  it('keeps readable slugs and route words', () => {
    expect(isLikelyId('production-lines')).toBe(false);
    expect(isLikelyId('colina-pack-s')).toBe(false);
    expect(isLikelyId('maintenance-request')).toBe(false);
    expect(isLikelyId('about')).toBe(false);
  });
});

describe('isLocalMaskedSource', () => {
  it('marks masked IPv4 loopback/unspecified addresses as local', () => {
    expect(isLocalMaskedSource('127.0.0.x')).toBe(true);
    expect(isLocalMaskedSource('127.4.5.x')).toBe(true);
    expect(isLocalMaskedSource('0.0.0.x')).toBe(true);
  });

  it('marks the masked IPv6 loopback/unspecified prefix as local', () => {
    expect(isLocalMaskedSource('0:0:0…')).toBe(true);
  });

  it('leaves real remote masks alone', () => {
    expect(isLocalMaskedSource('203.0.113.x')).toBe(false);
    expect(isLocalMaskedSource('2001:db8:85a3…')).toBe(false);
    expect(isLocalMaskedSource(null)).toBe(false);
  });
});
