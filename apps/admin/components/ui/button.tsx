import type {
  AnchorHTMLAttributes,
  ButtonHTMLAttributes,
  ReactNode,
} from 'react';

// Admin-only copy of the shared Button, introduced in Stage 6a2 so the new
// shell styling stays inside apps/admin. The class strings are the exact ones
// the admin rendered at the end of Stage 6a; packages/ui keeps the public
// site's original button untouched.

export type ButtonVariant = 'primary' | 'secondary' | 'ghost';
export type ButtonSize = 'sm' | 'md' | 'lg';

type CommonProps = {
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
  children: ReactNode;
};

type AnchorProps = CommonProps &
  Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'className'> & {
    href: string;
  };

type NativeButtonProps = CommonProps &
  Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'className'> & {
    href?: undefined;
  };

export type ButtonProps = AnchorProps | NativeButtonProps;

const baseClasses =
  'inline-flex items-center justify-center rounded-xl font-medium transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 disabled:pointer-events-none disabled:opacity-50 disabled:shadow-none';

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    'bg-gradient-to-b from-brand-600 to-brand-700 text-white shadow-sm shadow-brand-900/20 hover:from-brand-700 hover:to-brand-800',
  secondary:
    'border border-stone-200 bg-white text-stone-800 shadow-sm hover:border-stone-300 hover:bg-stone-50',
  ghost: 'text-brand-700 hover:bg-brand-50',
};

const sizeClasses: Record<ButtonSize, string> = {
  sm: 'min-h-8 px-3 py-1.5 text-sm',
  md: 'min-h-11 px-4 py-2 text-sm',
  lg: 'min-h-11 px-6 py-3 text-base',
};

function classesFor(props: ButtonProps) {
  return [
    baseClasses,
    variantClasses[props.variant ?? 'primary'],
    sizeClasses[props.size ?? 'md'],
    props.className,
  ]
    .filter(Boolean)
    .join(' ');
}

export function Button(props: ButtonProps) {
  if (props.href !== undefined) {
    const { variant, size, className, children, ...anchorProps } = props;
    void variant;
    void size;
    void className;
    return (
      <a className={classesFor(props)} {...anchorProps}>
        {children}
      </a>
    );
  }

  const { variant, size, className, children, href, ...buttonProps } = props;
  void variant;
  void size;
  void className;
  void href;
  return (
    <button className={classesFor(props)} {...buttonProps}>
      {children}
    </button>
  );
}
