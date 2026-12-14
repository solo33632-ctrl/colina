import type { ReactNode } from 'react';

// The dashboard greeting is deliberately time-of-day neutral: the server
// renders in UTC, so "Good morning" would be wrong for most of the world.
// The date underneath follows the active admin locale.
export function DashboardHeader({
  greeting,
  date,
  dateTime,
  actions,
}: {
  greeting: string;
  date: string;
  dateTime: string;
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold tracking-tight text-stone-900 sm:text-3xl">
          {greeting}
        </h1>
        <p className="mt-2 text-sm text-stone-600">
          <time dateTime={dateTime} data-testid="dashboard-date">
            {date}
          </time>
        </p>
      </div>
      {actions ? (
        <div className="flex flex-wrap items-center gap-2">{actions}</div>
      ) : null}
    </header>
  );
}
