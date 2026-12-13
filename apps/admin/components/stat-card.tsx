import { Link } from '@/i18n/navigation';
import { Icon, type IconName } from './icons';

// One count tile on the dashboard: the translated label for a content type
// plus its current count, and the whole tile links to the section that manages
// it. `highlighted` marks the actionable tile (new leads) without introducing a
// second colour system.
export function StatCard({
  href,
  label,
  count,
  icon,
  highlighted = false,
}: {
  href: string;
  label: string;
  count: number;
  icon: IconName;
  highlighted?: boolean;
}) {
  return (
    <Link
      href={href}
      className={[
        'block h-full rounded-card border p-5 shadow-card transition-all duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600',
        highlighted
          ? 'border-brand-200/80 bg-gradient-to-b from-brand-50 to-white hover:-translate-y-0.5 hover:shadow-card-hover'
          : 'border-stone-200/80 bg-white hover:-translate-y-0.5 hover:border-stone-300 hover:shadow-card-hover',
      ].join(' ')}
    >
      <span className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className={[
            'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border',
            highlighted
              ? 'border-brand-200 bg-white/80 text-brand-700'
              : 'border-stone-200 bg-stone-50 text-stone-500',
          ].join(' ')}
        >
          <Icon name={icon} className="h-4 w-4" />
        </span>
        {/* Two columns on a phone leave the label narrow, so it wraps to a
            second line instead of being cut off. */}
        <span
          className={[
            'min-w-0 pt-1.5 text-sm font-medium leading-tight',
            highlighted ? 'text-brand-800' : 'text-stone-600',
          ].join(' ')}
        >
          <span className="line-clamp-2">{label}</span>
        </span>
      </span>
      <span
        className={[
          'mt-4 block text-3xl font-semibold tracking-tight tabular-nums',
          highlighted ? 'text-brand-900' : 'text-stone-900',
        ].join(' ')}
      >
        {count}
      </span>
    </Link>
  );
}
