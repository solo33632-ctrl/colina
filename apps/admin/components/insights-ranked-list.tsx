'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';

// A ranked list of totals, shared by "Top pages" and "Most targeted".
//
// The server wrapper resolves every string (translated title, localized
// numbers, accessible rank wording), so this component only owns the
// expand/collapse state. The first ten rows are always visible; the rest stay
// in the already-loaded data and are revealed without another query.

export type RankedListRow = {
  key: string;
  rank: string;
  rankLabel: string;
  title: string;
  /** Muted monospace chip under the title, e.g. the stored path. */
  subtitle?: string;
  totalLabel: string;
  shareLabel: string;
  /** 0–100, used only for the thin bar width. */
  share: number;
  /** Code-owned targets read better in monospace than as prose. */
  monospaceTitle?: boolean;
};

export function InsightsRankedList({
  rows,
  initialCount = 10,
  showMoreLabel,
  showLessLabel,
  testId,
  itemTestId,
}: {
  rows: RankedListRow[];
  initialCount?: number;
  showMoreLabel: string;
  showLessLabel: string;
  testId: string;
  itemTestId: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? rows : rows.slice(0, initialCount);
  const hiddenCount = Math.max(0, rows.length - initialCount);

  return (
    <div data-testid={testId}>
      <ol className="grid gap-1">
        {visible.map((row) => (
          <li
            key={row.key}
            data-testid={itemTestId}
            className="grid grid-cols-[1.5rem_minmax(0,1fr)_3.5rem_4rem] items-center gap-3 rounded-xl px-1 py-3 transition-colors hover:bg-stone-50/80"
          >
            <span className="text-sm tabular-nums text-stone-500">
              <span className="sr-only">{row.rankLabel}: </span>
              <span aria-hidden="true">{row.rank}</span>
            </span>
            <div className="min-w-0">
              <p
                className={[
                  'truncate text-sm text-stone-900',
                  row.monospaceTitle ? 'font-mono' : 'font-medium',
                ].join(' ')}
              >
                {row.title}
              </p>
              {row.subtitle ? (
                <span
                  dir="ltr"
                  title={row.subtitle}
                  className="mt-1 block max-w-full truncate rounded-md bg-stone-100 px-1.5 py-0.5 font-mono text-[11px] leading-4 text-stone-600"
                >
                  {row.subtitle}
                </span>
              ) : null}
              <div
                className="mt-2 h-1.5 overflow-hidden rounded-full bg-stone-100"
                aria-hidden="true"
              >
                <div
                  className="h-full rounded-full bg-brand-600"
                  style={{ width: `${Math.min(100, Math.max(0, row.share))}%` }}
                />
              </div>
            </div>
            <span className="text-end text-sm font-semibold tabular-nums text-stone-900">
              {row.totalLabel}
            </span>
            <span className="text-end text-xs tabular-nums text-stone-500">
              {row.shareLabel}
            </span>
          </li>
        ))}
      </ol>

      {hiddenCount > 0 ? (
        <div className="mt-3 border-t border-stone-100 pt-3">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            aria-expanded={expanded}
            data-testid={`${testId}-more`}
            onClick={() => setExpanded((value) => !value)}
          >
            {expanded ? showLessLabel : showMoreLabel}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
