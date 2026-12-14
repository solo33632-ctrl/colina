import type { ReactNode } from 'react';

export type BreakdownRow = {
  key: string;
  label: string;
  total: number;
  share: number;
  /** Admin chart token, e.g. `bg-chart-section-home`. */
  color: string;
  totalLabel: string;
  shareLabel: string;
};

// The stacked bar answers "what is the shape of the window?" at a glance;
// the table beside/below it carries the exact numbers. Colour is never the
// only signal: every segment has a labelled row with views and share, and the
// bar itself is decorative for assistive technology.
export function InsightsBreakdown({
  rows,
  barTitle,
  labelHeader,
  viewsHeader,
  shareHeader,
  testId,
}: {
  rows: BreakdownRow[];
  barTitle: (row: BreakdownRow) => string;
  labelHeader: string;
  viewsHeader: string;
  shareHeader: string;
  testId: string;
}) {
  const positive = rows.filter((row) => row.total > 0);

  return (
    <div data-testid={testId} className="flex h-full flex-col">
      <div
        className="flex h-3 overflow-hidden rounded-full bg-stone-100"
        aria-hidden="true"
      >
        {positive.map((row) => (
          <div
            key={row.key}
            className={row.color}
            style={{ width: `${row.share}%` }}
            title={barTitle(row)}
          />
        ))}
      </div>

      <table className="mt-4 w-full table-fixed text-sm">
        <colgroup>
          <col />
          <col className="w-20" />
          <col className="w-16" />
        </colgroup>
        <thead>
          <tr className="border-b border-stone-100 text-[11px] uppercase tracking-[0.12em] text-stone-500 rtl:tracking-normal">
            <th scope="col" className="pb-2 pe-3 text-start font-semibold">
              {labelHeader}
            </th>
            <th scope="col" className="px-2 pb-2 text-end font-semibold">
              {viewsHeader}
            </th>
            <th scope="col" className="ps-2 pb-2 text-end font-semibold">
              {shareHeader}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={row.key}
              className="border-b border-stone-100 last:border-0"
            >
              <th
                scope="row"
                className="py-2 pe-3 text-start font-normal text-stone-700"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span
                    className={`h-2.5 w-2.5 shrink-0 rounded-sm ${row.color}`}
                    aria-hidden="true"
                  />
                  <span className="truncate">{row.label}</span>
                </span>
              </th>
              <td className="px-2 py-2 text-end tabular-nums text-stone-900">
                {row.totalLabel}
              </td>
              <td className="ps-2 py-2 text-end tabular-nums text-stone-500">
                {row.shareLabel}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function BreakdownCardBody({ children }: { children: ReactNode }) {
  return <div className="min-w-0">{children}</div>;
}

/**
 * Stage 6b: the dashboard's per-row progress variant of the same breakdown.
 * Each row carries its own label, exact count, share and a rounded bar, so the
 * card reads as one bar per status instead of a stacked total. Colour is still
 * decorative: the label and numbers are the accessible content.
 */
export function BreakdownProgressRows({
  rows,
  testId,
}: {
  rows: BreakdownRow[];
  testId: string;
}) {
  return (
    <ul data-testid={testId} className="grid gap-5">
      {rows.map((row) => (
        <li key={row.key} data-testid={`${testId}-${row.key}`}>
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <span className="flex min-w-0 items-center gap-2 text-sm font-medium text-stone-800">
              <span
                className={`h-2.5 w-2.5 shrink-0 rounded-sm ${row.color}`}
                aria-hidden="true"
              />
              <span className="truncate">{row.label}</span>
            </span>
            <span className="text-sm tabular-nums text-stone-500">
              <span className="font-semibold text-stone-900">
                {row.totalLabel}
              </span>{' '}
              <span aria-hidden="true">·</span> {row.shareLabel}
            </span>
          </div>
          <div
            className="mt-2 h-2 overflow-hidden rounded-full bg-stone-100"
            aria-hidden="true"
          >
            <div
              className={`h-full rounded-full ${row.color}`}
              style={{ width: `${Math.min(100, Math.max(0, row.share))}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
