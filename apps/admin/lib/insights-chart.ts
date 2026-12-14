// Pure geometry and presentation helpers for the two hand-built insights
// charts. No React and no database access, so every rule below is unit-tested
// without rendering a page or talking to PostgreSQL.
//
// Both charts are counts, so axis steps are always whole numbers. The charts
// deliberately share one scale builder: a line and its previous-period
// overlay (and the security bars) must never be drawn against different
// maxima, or a flat selected period can look like a collapse.

export type ChartPoint = { x: number; y: number };
export type ChartScale = { max: number; ticks: number[] };

const EPSILON = 1e-9;

function nextNiceStep(step: number): number {
  const magnitude = 10 ** Math.floor(Math.log10(step));
  const normalized = step / magnitude;
  const next = normalized < 2 ? 2 : normalized < 5 ? 5 : 10;
  return next * magnitude;
}

/**
 * A zero-based axis with roughly four intervals and only 1/2/5/10 steps.
 *
 * `maxValue` is the maximum of *both* series for the visitors chart. The
 * returned `max` is always at least `maxValue`, so nothing is clipped, and
 * forcing four intervals for tiny values keeps a single data point from
 * collapsing onto the baseline.
 */
export function niceScale(maxValue: number, targetIntervals = 4): ChartScale {
  const safe = Math.max(0, maxValue);
  const rough = Math.max(1, safe) / Math.max(1, targetIntervals);
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const normalized = rough / magnitude;
  const candidate =
    (normalized <= 1 ? 1 : normalized <= 2.5 ? 2 : normalized <= 5 ? 5 : 10) *
    magnitude;

  let step = Math.max(1, Math.round(candidate));
  let max = Math.max(step, Math.ceil(safe / step) * step);
  if (max / step < 3) {
    max = step * 4;
  }
  while (max / step > 5) {
    step = nextNiceStep(step);
    max = Math.ceil(Math.max(1, safe) / step) * step;
  }

  const ticks: number[] = [];
  for (let value = 0; value <= max + EPSILON; value += step) {
    ticks.push(Math.round(value * 1_000_000) / 1_000_000);
  }
  return { max, ticks };
}

/**
 * Indices of the x labels to draw: every point for a short window, otherwise
 * six evenly spaced positions including the first and last day. The result
 * always contains 5-7 labels for the 7/30/90-day ranges.
 */
export function labelIndices(count: number, maxLabels = 6): number[] {
  if (count <= 0) {
    return [];
  }
  if (count === 1) {
    return [0];
  }
  const target = count <= 7 ? count : Math.min(maxLabels, count);
  const indices = new Set<number>();
  for (let slot = 0; slot < target; slot += 1) {
    indices.add(Math.round((slot * (count - 1)) / (target - 1)));
  }
  indices.add(count - 1);
  return [...indices].sort((a, b) => a - b);
}

const round = (value: number) => Math.round(value * 100) / 100;

/** SVG path for a polyline; a single point is the caller's dot, not a path. */
export function linePath(points: ChartPoint[]): string {
  return points
    .map(
      (point, index) =>
        `${index === 0 ? 'M' : 'L'}${round(point.x)} ${round(point.y)}`
    )
    .join(' ');
}

/** The filled area under a line, down to the zero baseline. */
export function areaPath(points: ChartPoint[], baseline: number): string {
  if (points.length < 2) {
    return '';
  }
  const first = points[0];
  const last = points[points.length - 1];
  return `M${round(first.x)} ${round(baseline)} ${linePath(points).replace(
    /^M/,
    'L'
  )} L${round(last.x)} ${round(baseline)} Z`;
}

/**
 * A smooth version of {@link linePath}: each segment becomes a cubic curve
 * whose control points sit halfway between the two x positions, at the two
 * endpoint y values. That keeps the curve monotone in y — it cannot dip below
 * the zero baseline or invent a peak between real points — while still
 * removing the hard corners of a polyline.
 */
export function smoothLinePath(points: ChartPoint[]): string {
  if (points.length === 0) {
    return '';
  }
  const first = points[0];
  if (points.length === 1) {
    return `M${round(first.x)} ${round(first.y)}`;
  }

  let path = `M${round(first.x)} ${round(first.y)}`;
  for (let index = 1; index < points.length; index += 1) {
    const previous = points[index - 1];
    const point = points[index];
    const middle = round((previous.x + point.x) / 2);
    path += ` C${middle} ${round(previous.y)} ${middle} ${round(
      point.y
    )} ${round(point.x)} ${round(point.y)}`;
  }
  return path;
}

/** The filled area under {@link smoothLinePath}, down to the baseline. */
export function smoothAreaPath(points: ChartPoint[], baseline: number): string {
  if (points.length < 2) {
    return '';
  }
  const first = points[0];
  const last = points[points.length - 1];
  return `M${round(first.x)} ${round(baseline)} ${smoothLinePath(
    points
  ).replace(/^M/, 'L')} L${round(last.x)} ${round(baseline)} Z`;
}

export type BarLayout = {
  band: number;
  width: number;
  /** Distance from the left edge of a day slot to its centred bar. */
  offset: number;
  x: (index: number) => number;
};

/**
 * Column geometry for the security chart. A day slot can be much wider than
 * a readable bar (the one-day-only case), so the width is capped and the bar
 * is centred in the slot rather than becoming a giant block.
 */
export function barLayout(
  plotWidth: number,
  count: number,
  maxBarWidth = 28,
  widthRatio = 0.68
): BarLayout {
  const safeCount = Math.max(1, count);
  const band = plotWidth / safeCount;
  const width = Math.min(maxBarWidth, Math.max(2, band * widthRatio));
  const offset = (band - width) / 2;
  return {
    band,
    width,
    offset,
    x: (index: number) => round(band * index + offset),
  };
}

/**
 * True when the previous period dwarfs the selected one. The shared scale is
 * kept anyway; the chart only adds a note under the legend instead of making
 * the current line invisible without explanation.
 */
export function previousMuchHigher(
  current: number,
  previous: number,
  factor = 5
): boolean {
  if (previous <= 0) {
    return false;
  }
  if (current <= 0) {
    return true;
  }
  return previous / current > factor;
}

/**
 * Path segments that are cuids or long random identifiers rather than
 * human-readable slugs. They must never become the visible page title.
 */
export function isLikelyId(segment: string): boolean {
  return (
    /^c[a-z0-9]{20,}$/i.test(segment) ||
    /^[0-9a-f]{16,}$/i.test(segment) ||
    (/^[A-Za-z0-9_-]{24,}$/.test(segment) && /\d/.test(segment))
  );
}

/**
 * Masked loopback (`127.x.x.x`) and unspecified/loopback IPv6 (`::1`, `::`)
 * all arrive masked. The dashboard labels them "Local" instead of showing a
 * mask that looks like a real remote address.
 */
export function isLocalMaskedSource(
  masked: string | null | undefined
): boolean {
  if (!masked) {
    return false;
  }
  return (
    /^127\./.test(masked) ||
    /^0\.0\.0\./.test(masked) ||
    masked.startsWith('0:0:0')
  );
}
