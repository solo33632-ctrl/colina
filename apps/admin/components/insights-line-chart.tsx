'use client';

import { useState } from 'react';
import {
  areaPath,
  labelIndices,
  linePath,
  niceScale,
  previousMuchHigher,
  smoothAreaPath,
  smoothLinePath,
} from '@/lib/insights-chart';

const CHART = {
  width: 760,
  height: 280,
  left: 52,
  right: 30,
  top: 20,
  bottom: 38,
} as const;

export type TrafficChartPoint = {
  key: string;
  shortDate: string;
  fullDate: string;
  current: number;
  previous: number;
};

export type TrafficChartStrings = {
  ariaLabel: string;
  legendCurrent: string;
  legendPrevious: string;
  previousNote: string;
  keyboardHint: string;
  tableCaption: string;
  tableDate: string;
  tableCurrent: string;
  tablePrevious: string;
};

/**
 * The main visitors chart. It is a client component only because of the
 * tooltip: all geometry comes from the unit-tested pure helpers, and the same
 * numbers are always available in the visually hidden table.
 *
 * Time flows left to right in both languages, matching the rest of the
 * dashboard's charts. The tooltip text follows the page direction.
 */
export function InsightsLineChart({
  points,
  strings,
  direction,
  smooth = false,
  dashedGrid = false,
  testId = 'insights-traffic-chart',
}: {
  points: TrafficChartPoint[];
  strings: TrafficChartStrings;
  direction: 'ltr' | 'rtl';
  /** Stage 6b: the dashboard draws rounded strokes; Insights keeps its polyline. */
  smooth?: boolean;
  /** Stage 6b: the dashboard asks for light dashed gridlines. */
  dashedGrid?: boolean;
  testId?: string;
}) {
  const [active, setActive] = useState<number | null>(null);
  const [focused, setFocused] = useState(false);

  const scale = niceScale(
    Math.max(
      1,
      ...points.map((point) => Math.max(point.current, point.previous))
    )
  );
  const plotWidth = CHART.width - CHART.left - CHART.right;
  const plotHeight = CHART.height - CHART.top - CHART.bottom;
  const baseline = CHART.top + plotHeight;
  const totals = points.reduce(
    (sum, point) => ({
      current: sum.current + point.current,
      previous: sum.previous + point.previous,
    }),
    { current: 0, previous: 0 }
  );
  const warnPrevious = previousMuchHigher(totals.current, totals.previous);

  const x = (index: number) =>
    CHART.left +
    (points.length === 1
      ? plotWidth / 2
      : (index / (points.length - 1)) * plotWidth);
  const y = (count: number) =>
    CHART.top + plotHeight - (count / scale.max) * plotHeight;

  const currentPoints = points.map((point, index) => ({
    x: x(index),
    y: y(point.current),
  }));
  const previousPoints = points.map((point, index) => ({
    x: x(index),
    y: y(point.previous),
  }));
  const labelIndex = new Set(labelIndices(points.length));
  const area = smooth ? smoothAreaPath : areaPath;
  const line = smooth ? smoothLinePath : linePath;

  const show = (index: number) =>
    setActive(Math.min(points.length - 1, Math.max(0, index)));

  const onPointerMove = (event: React.PointerEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const viewX = ((event.clientX - rect.left) / rect.width) * CHART.width;
    const plotX = Math.min(CHART.left + plotWidth, Math.max(CHART.left, viewX));
    const index =
      points.length === 1
        ? 0
        : Math.round(((plotX - CHART.left) / plotWidth) * (points.length - 1));
    show(index);
  };

  const activePoint = active === null ? null : points[active];
  const activeX = active === null ? 0 : x(active);
  const activePercent = (activeX / CHART.width) * 100;
  const edge =
    activePercent < 22 ? 'start' : activePercent > 78 ? 'end' : 'center';
  const tooltipStyle =
    edge === 'start'
      ? { left: 0 }
      : edge === 'end'
        ? { right: 0 }
        : { left: `${activePercent}%`, transform: 'translateX(-50%)' };
  const tooltipText = activePoint
    ? `${activePoint.fullDate}: ${activePoint.current} ${strings.legendCurrent}, ${activePoint.previous} ${strings.legendPrevious}`
    : '';

  return (
    <figure className="min-w-0" dir="ltr" data-testid={testId}>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-stone-600">
        <span className="inline-flex items-center gap-2">
          <span
            className="h-0.5 w-5 rounded bg-chart-brand-line"
            aria-hidden="true"
          />
          {strings.legendCurrent}
        </span>
        <span className="inline-flex items-center gap-2">
          <span
            className="h-0.5 w-5 border-t-2 border-dashed border-chart-previous"
            aria-hidden="true"
          />
          {strings.legendPrevious}
        </span>
      </div>
      {warnPrevious ? (
        <p className="mt-1 text-xs text-stone-500">{strings.previousNote}</p>
      ) : null}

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
            setActive((current) => current ?? points.length - 1);
          }}
          onBlur={() => {
            setFocused(false);
            setActive(null);
          }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
              event.preventDefault();
              // Time runs left-to-right inside the chart in both languages,
              // so in RTL the visually left arrow moves to the next day.
              const forward =
                event.key ===
                (direction === 'rtl' ? 'ArrowLeft' : 'ArrowRight');
              const delta = forward ? 1 : -1;
              show((active ?? points.length - 1) + delta);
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
            <linearGradient
              id="traffic-area-gradient"
              x1="0"
              y1="0"
              x2="0"
              y2="1"
            >
              <stop
                offset="0%"
                stopColor="rgb(var(--chart-brand-line))"
                stopOpacity="0.24"
              />
              <stop
                offset="100%"
                stopColor="rgb(var(--chart-brand-line))"
                stopOpacity="0"
              />
            </linearGradient>
          </defs>

          {scale.ticks.map((tick) => (
            <g key={tick}>
              <line
                x1={CHART.left}
                y1={y(tick)}
                x2={CHART.width - CHART.right}
                y2={y(tick)}
                strokeWidth="1"
                strokeDasharray={dashedGrid && tick > 0 ? '4 6' : undefined}
                className={
                  tick === 0 ? 'stroke-chart-grid' : 'stroke-chart-grid-muted'
                }
              />
              <text
                x={CHART.left - 8}
                y={y(tick) + 4}
                textAnchor="end"
                className="fill-chart-axis text-[11px]"
              >
                {tick}
              </text>
            </g>
          ))}

          {points.length > 1 ? (
            <path
              d={area(currentPoints, baseline)}
              fill="url(#traffic-area-gradient)"
            />
          ) : null}
          {points.length > 1 ? (
            <path
              d={line(previousPoints)}
              fill="none"
              strokeWidth="1.5"
              strokeDasharray="4 4"
              className="stroke-chart-previous"
            />
          ) : null}
          {points.length > 1 ? (
            <path
              d={line(currentPoints)}
              fill="none"
              strokeWidth="2.5"
              strokeLinejoin="round"
              strokeLinecap="round"
              className="stroke-chart-brand-line"
            />
          ) : null}

          {points.map((point, index) =>
            index === points.length - 1 || active === index ? (
              <g key={`dot-${point.key}`}>
                {active === index ? (
                  <line
                    x1={currentPoints[index].x}
                    y1={CHART.top}
                    x2={currentPoints[index].x}
                    y2={baseline}
                    strokeWidth="1"
                    strokeDasharray="3 3"
                    className="stroke-chart-grid"
                  />
                ) : null}
                {index === points.length - 1 ? (
                  <circle
                    cx={currentPoints[index].x}
                    cy={currentPoints[index].y}
                    r="6"
                    className="fill-chart-brand-area stroke-chart-brand-line"
                    strokeWidth="2"
                  />
                ) : null}
                <circle
                  cx={currentPoints[index].x}
                  cy={currentPoints[index].y}
                  r={active === index ? 4.5 : 3}
                  className="fill-chart-brand-line"
                />
                {points.length === 1 ? (
                  <text
                    x={currentPoints[index].x}
                    y={currentPoints[index].y - 12}
                    textAnchor="middle"
                    className="fill-stone-900 text-[12px] font-semibold"
                  >
                    {point.current}
                  </text>
                ) : null}
              </g>
            ) : null
          )}

          {active !== null && activePoint && active !== points.length - 1 ? (
            <circle
              cx={currentPoints[active].x}
              cy={currentPoints[active].y}
              r="4.5"
              className="fill-chart-brand-line"
            />
          ) : null}
          {active !== null && activePoint && activePoint.previous > 0 ? (
            <circle
              cx={previousPoints[active].x}
              cy={previousPoints[active].y}
              r="3"
              className="fill-white stroke-chart-previous"
              strokeWidth="1.5"
            />
          ) : null}

          {points.map((point, index) =>
            labelIndex.has(index) ? (
              <text
                key={`label-${point.key}`}
                x={currentPoints[index].x}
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
            data-testid="insights-traffic-tooltip"
            data-side={edge}
            dir={direction}
            style={tooltipStyle}
            className="pointer-events-none absolute top-2 z-10 w-52 max-w-[calc(100%-1rem)] rounded-xl border border-stone-200 bg-white p-3 text-xs shadow-dialog"
          >
            <p className="font-medium text-stone-900">{activePoint.fullDate}</p>
            <dl className="mt-2 grid gap-1">
              <div className="flex items-center justify-between gap-3">
                <dt className="flex items-center gap-1.5 text-stone-500">
                  <span
                    className="h-0.5 w-3 rounded bg-chart-brand-line"
                    aria-hidden="true"
                  />
                  {strings.legendCurrent}
                </dt>
                <dd className="font-semibold tabular-nums text-stone-900">
                  {activePoint.current}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="flex items-center gap-1.5 text-stone-500">
                  <span
                    className="h-0 w-3 border-t-2 border-dashed border-chart-previous"
                    aria-hidden="true"
                  />
                  {strings.legendPrevious}
                </dt>
                <dd className="font-semibold tabular-nums text-stone-900">
                  {activePoint.previous}
                </dd>
              </div>
            </dl>
          </div>
        ) : null}
      </div>

      <p className="mt-1 text-[11px] text-stone-500">{strings.keyboardHint}</p>
      <p className="sr-only" aria-live="polite">
        {tooltipText}
      </p>

      <div className="sr-only">
        <table data-testid="insights-traffic-chart-table">
          <caption>{strings.tableCaption}</caption>
          <thead>
            <tr>
              <th scope="col">{strings.tableDate}</th>
              <th scope="col">{strings.tableCurrent}</th>
              <th scope="col">{strings.tablePrevious}</th>
            </tr>
          </thead>
          <tbody>
            {points.map((point) => (
              <tr key={point.key}>
                <th scope="row">{point.fullDate}</th>
                <td>{point.current}</td>
                <td>{point.previous}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}
