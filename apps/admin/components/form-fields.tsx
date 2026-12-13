import type { ReactNode } from 'react';

// Admin-local copy of the web form primitives
// (`apps/web/components/form-fields.tsx`). Duplicated rather than shared
// on purpose: the two apps must never import each other's code (separate
// deploys, separate cookie/session domains).

export const inputClasses =
  'min-h-11 w-full rounded-xl border border-stone-200 bg-white px-3.5 py-2.5 text-sm text-stone-900 shadow-sm transition-colors placeholder:text-stone-500 focus:border-brand-600 focus:outline-none focus:ring-1 focus:ring-brand-600';

// Native selects share the field surface; the extra end padding leaves room
// for the platform arrow in both LTR and RTL.
export const selectClasses = `${inputClasses} pe-9`;

const errorClasses = 'mt-1 text-sm text-red-700';

export type FieldProps = {
  id: string;
  label: ReactNode;
  error?: string;
  children: ReactNode;
};

// Shared label + control + error block. Presentational only — validation
// lives in each form's Zod schema.
export function Field({ id, label, error, children }: FieldProps) {
  return (
    <div>
      <label
        htmlFor={id}
        className="mb-1.5 block text-sm font-medium text-stone-700"
      >
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${id}-error`} role="alert" className={errorClasses}>
          {error}
        </p>
      ) : null}
    </div>
  );
}
