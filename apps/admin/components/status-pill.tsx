import type { ReactNode } from 'react';

// Shared soft status pill: the existing semantic colour pairs plus a leading
// dot. The dot is decorative, so the label text stays the accessible content.
export type StatusTone =
  | 'brand'
  | 'brandSoft'
  | 'neutral'
  | 'warning'
  | 'danger';

const TONE_CLASSES: Record<StatusTone, string> = {
  brand: 'border-brand-200 bg-brand-100 text-brand-800',
  brandSoft: 'border-brand-200 bg-brand-50 text-brand-700',
  neutral: 'border-stone-200 bg-stone-100 text-stone-700',
  warning: 'border-amber-300 bg-amber-50 text-amber-900',
  danger: 'border-red-300 bg-red-50 text-red-700',
};

const DOT_CLASSES: Record<StatusTone, string> = {
  brand: 'bg-brand-700',
  brandSoft: 'bg-brand-600',
  neutral: 'bg-stone-400',
  warning: 'bg-amber-500',
  danger: 'bg-red-600',
};

export function StatusPill({
  children,
  tone = 'neutral',
  className,
}: {
  children: ReactNode;
  tone?: StatusTone;
  className?: string;
}) {
  return (
    <span
      className={[
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-medium',
        TONE_CLASSES[tone],
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <span
        aria-hidden="true"
        className={`h-1.5 w-1.5 shrink-0 rounded-full ${DOT_CLASSES[tone]}`}
      />
      {children}
    </span>
  );
}
