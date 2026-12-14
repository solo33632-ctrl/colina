import type { ReactNode } from 'react';
import { MetricCard } from './metric-card';

export type DashboardKpi = {
  key: string;
  label: string;
  value: ReactNode;
  icon: ReactNode;
  delta?: ReactNode;
  testId: string;
};

// One wide card divided by hairlines into four KPI cells plus the gauge cell.
// The hairline grid is a 1px gap over a stone background, so it works at every
// breakpoint without directional border utilities.
export function DashboardKpiCard({
  heading,
  kpis,
  gauge,
}: {
  heading: string;
  kpis: DashboardKpi[];
  gauge: ReactNode;
}) {
  return (
    <section
      aria-labelledby="dashboard-kpi-heading"
      className="mt-6 overflow-hidden rounded-3xl border border-stone-200/80 bg-stone-100 shadow-[0_1px_2px_0_rgb(41_37_36_/_0.04),0_18px_40px_-24px_rgb(41_37_36_/_0.18)]"
    >
      <h2 id="dashboard-kpi-heading" className="sr-only">
        {heading}
      </h2>
      <div className="grid gap-px sm:grid-cols-2 xl:grid-cols-5">
        {kpis.map((kpi) => (
          <div key={kpi.key} className="bg-white">
            <MetricCard
              variant="cell"
              label={kpi.label}
              value={kpi.value}
              icon={kpi.icon}
              detail={kpi.delta}
              testId={kpi.testId}
            />
          </div>
        ))}
        <div className="bg-white p-5 sm:p-6">{gauge}</div>
      </div>
    </section>
  );
}
