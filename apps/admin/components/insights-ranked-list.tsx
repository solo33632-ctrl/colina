'use client';

import { useState } from 'react';
import { Link } from '@/i18n/navigation';
import { AdminThumb } from './admin-thumb';
import { Button } from '@/components/ui/button';

// A ranked list of totals, shared by "Top pages", "Most targeted" and the
// dashboard's "Most viewed machines".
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
  /** Set false for readable labels such as a category name. Defaults to true. */
  subtitleMono?: boolean;
  /** Admin thumbnail source; omitted rows keep the original grid. */
  thumbnailUrl?: string | null;
  /** Makes the title a link, e.g. to the machine edit page. */
  href?: string;
  totalLabel: string;
  shareLabel: string;
  /** 0–100, used only for the thin bar width. */
  share: number;
  /** Code-owned targets read better in monospace than as prose. */
  monospaceTitle?: boolean;
  /** False hides the share column and its bar (dashboard top machines). */
  showShare?: boolean;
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
  const withThumbnails = rows.some((row) => row.thumbnailUrl !== undefined);
  const withShare = rows.some((row) => row.showShare !== false);

  return (
    <div data-testid={testId}>
      <ol className="grid gap-1">
        {visible.map((row) => (
          <li
            key={row.key}
            data-testid={itemTestId}
            className={[
              'grid items-center gap-3 rounded-xl px-1 py-3 transition-colors hover:bg-stone-50/80',
              withThumbnails && withShare
                ? 'grid-cols-[1.25rem_2.5rem_minmax(0,1fr)_3.5rem_4rem]'
                : withThumbnails
                  ? 'grid-cols-[1.25rem_2.5rem_minmax(0,1fr)_3.5rem]'
                  : withShare
                    ? 'grid-cols-[1.5rem_minmax(0,1fr)_3.5rem_4rem]'
                    : 'grid-cols-[1.5rem_minmax(0,1fr)_3.5rem]',
            ].join(' ')}
          >
            <span className="text-sm tabular-nums text-stone-500">
              <span className="sr-only">{row.rankLabel}: </span>
              <span aria-hidden="true">{row.rank}</span>
            </span>
            {withThumbnails ? (
              <AdminThumb src={row.thumbnailUrl ?? null} name={row.title} />
            ) : null}
            <div className="min-w-0">
              <p
                className={[
                  'truncate text-sm text-stone-900',
                  row.monospaceTitle ? 'font-mono' : 'font-medium',
                ].join(' ')}
              >
                {row.href ? (
                  <Link
                    href={row.href}
                    className="rounded hover:text-brand-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
                  >
                    {row.title}
                  </Link>
                ) : (
                  row.title
                )}
              </p>
              {row.subtitle ? (
                row.subtitleMono === false ? (
                  <p className="mt-0.5 block max-w-full truncate text-xs text-stone-500">
                    {row.subtitle}
                  </p>
                ) : (
                  <span
                    dir="ltr"
                    title={row.subtitle}
                    className="mt-1 block max-w-full truncate rounded-md bg-stone-100 px-1.5 py-0.5 font-mono text-[11px] leading-4 text-stone-600"
                  >
                    {row.subtitle}
                  </span>
                )
              ) : null}
              {withShare ? (
                <div
                  className="mt-2 h-1.5 overflow-hidden rounded-full bg-stone-100"
                  aria-hidden="true"
                >
                  <div
                    className="h-full rounded-full bg-brand-600"
                    style={{
                      width: `${Math.min(100, Math.max(0, row.share))}%`,
                    }}
                  />
                </div>
              ) : null}
            </div>
            <span className="text-end text-sm font-semibold tabular-nums text-stone-900">
              {row.totalLabel}
            </span>
            {withShare ? (
              <span className="text-end text-xs tabular-nums text-stone-500">
                {row.shareLabel}
              </span>
            ) : null}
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
