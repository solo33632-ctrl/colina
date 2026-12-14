import type { ReactNode } from 'react';

// One number on the insights dashboard: a label over a large value, with an
// optional delta pill and a muted caption underneath.
//
// Deliberately not `StatCard`, which links to the section that manages the
// thing it counts. Nothing here is managed — a page view and a blocked
// submission are read-only facts with nowhere to go — so this tile does not
// pretend to be clickable.
//
// `tone` only tints the security tiles that have something to report; a zero
// stays neutral white with a green check supplied by the caller.
export function MetricCard({
  label,
  value,
  detail,
  caption,
  icon,
  tone = 'neutral',
  variant = 'card',
  testId,
}: {
  label: string;
  value: ReactNode;
  detail?: ReactNode;
  caption?: ReactNode;
  icon?: ReactNode;
  tone?: 'neutral' | 'amber' | 'red';
  /**
   * `cell` drops the card border/shadow so the metric can live inside a
   * dashboard's shared KPI card; the default keeps the Insights card look.
   */
  variant?: 'card' | 'cell';
  /** Stable hook for the e2e suite, which has to read a count off this tile. */
  testId?: string;
}) {
  const styles =
    tone === 'amber'
      ? {
          card: 'border-amber-300/80 bg-amber-50/90',
          label: 'text-amber-900',
          value: 'text-amber-950',
        }
      : tone === 'red'
        ? {
            card: 'border-red-300/80 bg-red-50/90',
            label: 'text-red-900',
            value: 'text-red-950',
          }
        : {
            card: 'border-stone-200/80 bg-white',
            label: 'text-stone-500',
            value: 'text-stone-900',
          };

  return (
    <div
      data-testid={testId}
      data-tone={tone}
      data-variant={variant}
      className={[
        'flex h-full flex-col',
        variant === 'cell'
          ? 'p-5 sm:p-6'
          : ['rounded-card border p-5 shadow-card sm:p-6', styles.card].join(
              ' '
            ),
      ].join(' ')}
    >
      <div className="flex items-start justify-between gap-3">
        <p
          className={['text-sm font-medium leading-tight', styles.label].join(
            ' '
          )}
        >
          {label}
        </p>
        {icon ? <span className="shrink-0">{icon}</span> : null}
      </div>
      <div
        data-testid={testId ? `${testId}-value` : undefined}
        className={[
          'mt-3 text-3xl font-semibold tracking-tight tabular-nums',
          styles.value,
        ].join(' ')}
      >
        {value}
      </div>
      {detail ? (
        <div
          data-testid={testId ? `${testId}-detail` : undefined}
          className="mt-3"
        >
          {detail}
        </div>
      ) : null}
      {caption ? (
        <p className="mt-2 text-xs leading-relaxed text-stone-500">{caption}</p>
      ) : null}
    </div>
  );
}
