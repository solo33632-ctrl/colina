import type { ReactNode } from 'react';

// Admin-only copy of the shared Card, introduced in Stage 6a2 so the new
// shell styling stays inside apps/admin. The class strings are the exact ones
// the admin rendered at the end of Stage 6a; packages/ui keeps the public
// site's original card untouched.

export type CardProps = {
  title?: ReactNode;
  description?: ReactNode;
  /** Optional right-aligned control in the card header. */
  action?: ReactNode;
  className?: string;
  children?: ReactNode;
};

export function Card({
  title,
  description,
  action,
  className,
  children,
}: CardProps) {
  const hasHeader = Boolean(title || description || action);

  return (
    <section
      className={[
        'rounded-3xl border border-stone-200/80 bg-white p-6 shadow-[0_1px_2px_0_rgb(41_37_36_/_0.04),0_18px_40px_-24px_rgb(41_37_36_/_0.18)]',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {hasHeader ? (
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            {title ? (
              <h2 className="text-lg font-semibold tracking-tight text-stone-900">
                {title}
              </h2>
            ) : null}
            {description ? (
              <p className="mt-1 text-sm leading-relaxed text-stone-500">
                {description}
              </p>
            ) : null}
          </div>
          {action ? <div className="shrink-0">{action}</div> : null}
        </div>
      ) : null}
      {children}
    </section>
  );
}
