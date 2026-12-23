import type { StatsCounts } from "@tucatalogo/types";
import { cn } from "@tucatalogo/ui";

import {
  statsConversionLabel,
  statsVariation,
  type StatsVariationTone,
} from "~/lib/panel-stats";

const TONE_CLASS: Record<StatsVariationTone, string> = {
  positive: "text-success",
  negative: "text-danger",
  neutral: "text-text-muted",
};

/**
 * Tarjetas del periodo: vistas, añadidos al carrito y pedidos con variación
 * frente al periodo anterior, más la conversión vistas→pedidos (issue 155).
 */
export function StatsSummaryCards({
  totals,
  previousTotals,
}: {
  totals: StatsCounts;
  previousTotals: StatsCounts;
}) {
  const cards = [
    {
      label: "Vistas",
      value: totals.productViews,
      variation: statsVariation(totals.productViews, previousTotals.productViews),
    },
    {
      label: "Añadidos al carrito",
      value: totals.addToCart,
      variation: statsVariation(totals.addToCart, previousTotals.addToCart),
    },
    {
      label: "Pedidos",
      value: totals.whatsappOrders,
      variation: statsVariation(totals.whatsappOrders, previousTotals.whatsappOrders),
    },
  ];

  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {cards.map((card) => (
        <article
          key={card.label}
          className="rounded-[var(--radius-md)] border-[length:var(--border-width)] border-border bg-surface p-4"
        >
          <h3 className="text-xs font-medium uppercase tracking-wider text-text-muted">
            {card.label}
          </h3>
          <p className="mt-1 font-heading text-2xl font-semibold tabular-nums">{card.value}</p>
          <p className="mt-0.5 text-xs">
            <span
              className={cn("font-medium tabular-nums", TONE_CLASS[card.variation.tone])}
            >
              {card.variation.text}
            </span>{" "}
            <span className="text-text-muted">vs. periodo anterior</span>
          </p>
        </article>
      ))}
      <article className="rounded-[var(--radius-md)] border-[length:var(--border-width)] border-border bg-surface p-4">
        <h3 className="text-xs font-medium uppercase tracking-wider text-text-muted">
          Conversión vistas → pedidos
        </h3>
        <p className="mt-1 font-heading text-2xl font-semibold tabular-nums">
          {statsConversionLabel(totals)}
        </p>
        <p className="mt-0.5 text-xs text-text-muted">Pedidos ÷ vistas en el periodo</p>
      </article>
    </div>
  );
}
