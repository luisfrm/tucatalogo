import type { PanelStats } from "@tucatalogo/types";

import { isStatsEmpty, rankTopProducts } from "~/lib/panel-stats";

import { PanelEmpty } from "./panel-ui";
import { StatsDailyChart } from "./stats-daily-chart";
import { StatsPeriodSelector } from "./stats-period-selector";
import { StatsSummaryCards } from "./stats-summary-cards";
import { StatsTopProducts } from "./stats-top-products";

/**
 * Bloque de estadísticas V1 del dashboard de `/panel-admin` (issue 155).
 * Lee solo de D1 vía `getPanelStats`; sin página nueva ni módulo de permisos.
 */
export function PanelStatsBlock({
  stats,
  siteId,
}: {
  stats: PanelStats;
  siteId: string | null;
}) {
  const empty = isStatsEmpty(stats.totals);
  const hadPreviousActivity = !isStatsEmpty(stats.previousTotals);
  const emptyPeriodHint =
    stats.period === "7d"
      ? "No hubo vistas, añadidos al carrito ni pedidos en este periodo. Prueba con un periodo más largo."
      : "No hubo vistas, añadidos al carrito ni pedidos en los últimos 30 días.";
  const ranked = rankTopProducts(stats.topProducts);

  return (
    <section aria-label="Estadísticas de la tienda" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-heading text-base font-semibold">Estadísticas</h2>
          <p className="mt-0.5 text-xs text-text-muted">
            Datos en UTC · se actualizan cada hora
          </p>
        </div>
        <StatsPeriodSelector period={stats.period} siteId={siteId} />
      </div>

      {empty ? (
        hadPreviousActivity ? (
          <PanelEmpty
            title="Sin actividad en este periodo"
            description={emptyPeriodHint}
          />
        ) : (
          <PanelEmpty
            title="Todavía no hay estadísticas"
            description="Cuando tu tienda reciba visitas, añadidos al carrito y pedidos por WhatsApp, verás aquí el resumen del periodo."
          />
        )
      ) : (
        <>
          <StatsSummaryCards totals={stats.totals} previousTotals={stats.previousTotals} />
          <StatsDailyChart days={stats.daily} />
          {ranked.length > 0 ? <StatsTopProducts products={ranked} /> : null}
        </>
      )}
    </section>
  );
}
