import { STATS_PERIODS, type StatsPeriod } from "@tucatalogo/types";
import { cn } from "@tucatalogo/ui";
import { Link } from "react-router";

import { STATS_PERIOD_LABELS, statsPeriodHref } from "~/lib/panel-stats";

/**
 * Selector 7/30 días del dashboard (issue 155). Son enlaces que navegan por la
 * query `?period=` (sin estado solo-cliente): sobrevive a recargar y conserva
 * `?siteId` en dev/local.
 */
export function StatsPeriodSelector({
  period,
  siteId,
}: {
  period: StatsPeriod;
  siteId: string | null;
}) {
  return (
    <nav
      aria-label="Periodo de las estadísticas"
      className="flex items-center gap-1 rounded-[var(--radius-md)] border-[length:var(--border-width)] border-border bg-surface-2 p-1"
    >
      {STATS_PERIODS.map((option) => {
        const active = option === period;
        return (
          <Link
            key={option}
            to={statsPeriodHref(option, siteId)}
            aria-current={active ? "page" : undefined}
            className={cn(
              "inline-flex min-h-11 items-center rounded-[var(--radius-sm)] px-3 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)] sm:min-h-9",
              active
                ? "bg-primary text-on-primary"
                : "text-text-muted hover:bg-surface-container-high hover:text-text",
            )}
          >
            {STATS_PERIOD_LABELS[option]}
          </Link>
        );
      })}
    </nav>
  );
}
