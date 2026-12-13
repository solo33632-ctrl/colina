'use client';

import { useState } from 'react';
import type { SecurityEventType } from '@colina/db';
import { barLayout, labelIndices, niceScale } from '@/lib/insights-chart';
import { formatNumber } from '@/lib/format';

const CHART = {
  width: 720,
  height: 300,
  left: 44,
  right: 20,
  top: 24,
  bottom: 40,
} as const;

const FILL_CLASSES: Record<SecurityEventType, string> = {
  RATE_LIMITED: 'fill-chart-security-rate',
  HONEYPOT_CAUGHT: 'fill-chart-security-honeypot',
  LOGIN_FAILED: 'fill-chart-security-login',
};

const PATTERN_IDS: Partial<Record<SecurityEventType, string>> = {
  HONEYPOT_CAUGHT: 'security-honeypot-hatch',
  LOGIN_FAILED: 'security-login-hatch',
};

const SWATCH_STYLES: Partial<Record<SecurityEventType, string>> = {
  HONEYPOT_CAUGHT:
    'repeating-linear-gradient(45deg, rgb(255 255 255 / 0.45) 0 1px, transparent 1px 4px)',
  LOGIN_FAILED:
    'repeating-linear-gradient(-45deg, rgb(255 255 255 / 0.45) 0 1px, transparent 1px 4px)',
};

export type SecurityChartPoint = {
  key: string;
  shortDate: string;
  fullDate: string;
  total: number;
  counts: Record<SecurityEventType, number>;
};

export type SecurityChartSegment = {
  type: SecurityEventType;
  label: string;
  totalLabel: string;
};

export type SecurityChartStrings = {
  ariaLabel: string;
  keyboardHint: string;
  tableCaption: string;
  tableDate: string;
  tableTotal: string;
};

/**
 * Stacked columns, one per day. A day slot can be much wider than a readable
 * bar, so the width is capped and the bar is centred in its slot; a single day
 * with data is a 28px column, never a giant block.
 *
 * The client component owns only hover/focus: scale, bar geometry and label
 * positions come from the unit-tested helpers shared with the visitors chart.
 */
export function InsightsSecurityBarChart({
  points,
  segments,
  strings,
  locale,
  direction,
}: {
  points: SecurityChartPoint[];
  segments: SecurityChartSegment[];
  strings: SecurityChartStrings;
  locale: 'ar' | 'en';
  direction: 'ltr' | 'rtl';
}) {
  const [active, setActive] = useState<number | null>(null);
  const [focused, setFocused] = useState(false);

  if (points.length === 0) {
    return null;
  }

  const scale = niceScale(Math.max(0, ...points.map((point) => point.total)));
  const plotWidth = CHART.width - CHART.left - CHART.right;
  const plotHeight = CHART.height - CHART.top - CHART.bottom;
  const baseline = CHART.top + plotHeight;
  const layout = barLayout(plotWidth, points.length, 28);
  const labelIndex = new Set(labelIndices(points.length));
  const heightFor = (count: number) =>
    Math.round((count / scale.max) * plotHeight * 100) / 100;
  const yFor = (count: number) =>
    Math.round((baseline - (count / scale.max) * plotHeight) * 100) / 100;

  const show = (index: number) =>
    setActive(Math.min(points.length - 1, Math.max(0, index)));

  const onPointerMove = (event: React.PointerEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const viewX = ((event.clientX - rect.left) / rect.width) * CHART.width;
    const slot = Math.floor((viewX - CHART.left) / layout.band);
    show(slot);
  };

  const activePoint = active === null ? null : points[active];
  const activeLeft = active === null ? 0 : CHART.left + layout.band * active;
  const activePercent = (activeLeft / CHART.width) * 100;
  const edge =
    activePercent < 22 ? 'start' : activePercent > 78 ? 'end' : 'center';
  const tooltipStyle =
    edge === 'start'
      ? { left: 0 }
      : edge === 'end'
        ? { right: 0 }
        : { left: `${activePercent}%`, transform: 'translateX(-50%)' };
  const liveText = activePoint
    ? `${activePoint.fullDate}: ${segments
        .map(
          (segment) =>
            `${segment.label} ${formatNumber(
              activePoint.counts[segment.type] ?? 0,
              locale
            )}`
        )
        .join(', ')}`
    : '';

  return (
    <figure className="min-w-0" data-testid="insights-security-chart">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-stone-600">
        {segments.map((segment) => (
          <span key={segment.type} className="inline-flex items-center gap-2">
            <span
              aria-hidden="true"
              className={`h-2.5 w-2.5 shrink-0 rounded-sm ${FILL_CLASSES[segment.type]}`}
              style={
                SWATCH_STYLES[segment.type]
                  ? { backgroundImage: SWATCH_STYLES[segment.type] }
                  : undefined
              }
            />
            <span>{segment.label}</span>
            <span className="tabular-nums text-stone-500">
              {segment.totalLabel}
            </span>
          </span>
        ))}
      </div>

      <div className="relative mt-3">
        <svg
          viewBox={`0 0 ${CHART.width} ${CHART.height}`}
          preserveAspectRatio="xMidYMid meet"
          role="img"
          aria-label={strings.ariaLabel}
          tabIndex={0}
          className="block h-auto w-full rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
          onPointerMove={onPointerMove}
          onPointerLeave={() => {
            if (!focused) {
              setActive(null);
            }
          }}
          onFocus={() => {
            setFocused(true);
            const lastWithData = points.reduce(
              (found, point, index) => (point.total > 0 ? index : found),
              points.length - 1
            );
            setActive((current) => current ?? lastWithData);
          }}
          onBlur={() => {
            setFocused(false);
            setActive(null);
          }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
              event.preventDefault();
              // The chart itself always runs left-to-right; in RTL the
              // visually left arrow is the one that moves forward.
              const forward =
                event.key ===
                (direction === 'rtl' ? 'ArrowLeft' : 'ArrowRight');
              show((active ?? points.length - 1) + (forward ? 1 : -1));
            } else if (event.key === 'Home') {
              event.preventDefault();
              show(0);
            } else if (event.key === 'End') {
              event.preventDefault();
              show(points.length - 1);
            }
          }}
        >
          <title>{strings.ariaLabel}</title>
          <defs>
            <pattern
              id="security-honeypot-hatch"
              width="7"
              height="7"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(45)"
            >
              <rect
                width="7"
                height="7"
                className="fill-chart-security-honeypot"
              />
              <line
                x1="0"
                y1="0"
                x2="0"
                y2="7"
                strokeWidth="1"
                strokeOpacity="0.35"
                className="stroke-chart-pattern-ink"
              />
            </pattern>
            <pattern
              id="security-login-hatch"
              width="7"
              height="7"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(-45)"
            >
              <rect
                width="7"
                height="7"
                className="fill-chart-security-login"
              />
              <line
                x1="0"
                y1="0"
                x2="0"
                y2="7"
                strokeWidth="1"
                strokeOpacity="0.35"
                className="stroke-chart-pattern-ink"
              />
            </pattern>
          </defs>

          {scale.ticks.map((tick) => (
            <g key={tick}>
              <line
                x1={CHART.left}
                y1={yFor(tick)}
                x2={CHART.width - CHART.right}
                y2={yFor(tick)}
                strokeWidth="1"
                className={
                  tick === 0 ? 'stroke-chart-grid' : 'stroke-chart-grid-muted'
                }
              />
              <text
                x={CHART.left - 8}
                y={yFor(tick) + 4}
                textAnchor="end"
                className="fill-chart-axis text-[11px]"
              >
                {formatNumber(tick, locale)}
              </text>
            </g>
          ))}

          {active !== null ? (
            <line
              x1={activeLeft + layout.band / 2}
              y1={CHART.top}
              x2={activeLeft + layout.band / 2}
              y2={baseline}
              strokeWidth="1"
              strokeDasharray="3 3"
              className="stroke-chart-grid"
            />
          ) : null}

          {points.map((point, index) => {
            const barX = CHART.left + layout.x(index);
            let stack = 0;
            return (
              <g key={point.key}>
                {segments.map((segment) => {
                  const count = point.counts[segment.type] ?? 0;
                  if (count <= 0) {
                    return null;
                  }
                  const height = heightFor(count);
                  const y = Math.round((baseline - stack - height) * 100) / 100;
                  stack += height;
                  const pattern = PATTERN_IDS[segment.type];
                  return (
                    <rect
                      key={segment.type}
                      x={barX}
                      y={y}
                      width={layout.width}
                      height={height}
                      className={
                        pattern ? undefined : FILL_CLASSES[segment.type]
                      }
                      fill={pattern ? `url(#${pattern})` : undefined}
                    />
                  );
                })}
                {points.length === 1 && point.total > 0 ? (
                  <text
                    x={barX + layout.width / 2}
                    y={baseline - heightFor(point.total) - 8}
                    textAnchor="middle"
                    className="fill-stone-900 text-[12px] font-semibold"
                  >
                    {formatNumber(point.total, locale)}
                  </text>
                ) : null}
              </g>
            );
          })}

          {points.map((point, index) =>
            labelIndex.has(index) ? (
              <text
                key={`label-${point.key}`}
                x={CHART.left + layout.x(index) + layout.width / 2}
                y={baseline + 20}
                textAnchor="middle"
                className="fill-chart-axis text-[11px]"
              >
                {point.shortDate}
              </text>
            ) : null
          )}
        </svg>

        {active !== null && activePoint ? (
          <div
            data-testid="insights-security-tooltip"
            data-side={edge}
            dir={direction}
            style={tooltipStyle}
            className="pointer-events-none absolute top-2 z-10 w-56 max-w-[calc(100%-1rem)] rounded-xl border border-stone-200 bg-white p-3 text-xs shadow-dialog"
          >
            <p className="font-medium text-stone-900">{activePoint.fullDate}</p>
            <dl className="mt-2 grid gap-1">
              {segments.map((segment) => (
                <div
                  key={segment.type}
                  className="flex items-center justify-between gap-3"
                >
                  <dt className="flex min-w-0 items-center gap-1.5 text-stone-500">
                    <span
                      aria-hidden="true"
                      className={`h-2 w-2 shrink-0 rounded-sm ${FILL_CLASSES[segment.type]}`}
                      style={
                        SWATCH_STYLES[segment.type]
                          ? {
                              backgroundImage: SWATCH_STYLES[segment.type],
                            }
                          : undefined
                      }
                    />
                    <span className="truncate">{segment.label}</span>
                  </dt>
                  <dd className="font-semibold tabular-nums text-stone-900">
                    {formatNumber(
                      activePoint.counts[segment.type] ?? 0,
                      locale
                    )}
                  </dd>
                </div>
              ))}
              <div className="mt-1 flex items-center justify-between gap-3 border-t border-stone-100 pt-1.5">
                <dt className="text-stone-600">{strings.tableTotal}</dt>
                <dd className="font-semibold tabular-nums text-stone-900">
                  {formatNumber(activePoint.total, locale)}
                </dd>
              </div>
            </dl>
          </div>
        ) : null}
      </div>

      <p className="mt-1 text-[11px] text-stone-500">{strings.keyboardHint}</p>
      <p className="sr-only" aria-live="polite">
        {liveText}
      </p>

      <div className="sr-only">
        <table data-testid="insights-security-chart-table">
          <caption>{strings.tableCaption}</caption>
          <thead>
            <tr>
              <th scope="col">{strings.tableDate}</th>
              {segments.map((segment) => (
                <th key={segment.type} scope="col">
                  {segment.label}
                </th>
              ))}
              <th scope="col">{strings.tableTotal}</th>
            </tr>
          </thead>
          <tbody>
            {points.map((point) => (
              <tr key={point.key}>
                <th scope="row">{point.fullDate}</th>
                {segments.map((segment) => (
                  <td key={segment.type}>
                    {formatNumber(point.counts[segment.type] ?? 0, locale)}
                  </td>
                ))}
                <td>{formatNumber(point.total, locale)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}
