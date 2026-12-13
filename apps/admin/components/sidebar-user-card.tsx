'use client';

import { LogoutButton } from './logout-button';

// Bottom of the sidebar: who is signed in, their role, and the existing logout
// control. The accessible name of the control still comes from `Auth.logout`.
export function SidebarUserCard({
  name,
  email,
  roleLabel,
}: {
  name: string | null;
  email: string;
  roleLabel: string;
}) {
  const displayName = name?.trim() || email;
  const initials = initialsFor(name, email);

  return (
    <div
      data-testid="sidebar-user-card"
      className="border-t border-stone-200/70 p-3"
    >
      <div className="rounded-2xl border border-stone-200/70 bg-stone-50/80 p-3">
        <div className="flex items-center gap-3">
          <span
            data-testid="sidebar-user-avatar"
            aria-hidden="true"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-100 text-sm font-semibold text-brand-800"
          >
            {initials}
          </span>
          <div className="min-w-0 flex-1">
            <p
              dir={name?.trim() ? 'auto' : 'ltr'}
              title={email}
              className="truncate text-sm font-semibold text-stone-900"
            >
              {displayName}
            </p>
            <p className="mt-0.5 text-xs font-medium text-stone-600">
              {roleLabel}
            </p>
          </div>
        </div>
        <LogoutButton className="mt-3 w-full" />
      </div>
    </div>
  );
}

function initialsFor(name: string | null, email: string): string {
  const source = name?.trim() || email;
  const parts = source.split(/[\s@._-]+/).filter(Boolean);
  const letters =
    parts.length > 1 ? `${parts[0][0]}${parts[1][0]}` : source.slice(0, 2);
  return letters.toLocaleUpperCase();
}
