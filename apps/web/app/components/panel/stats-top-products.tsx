import type { PanelStatsTopProduct } from "@tucatalogo/types";

import { PanelCard } from "./panel-ui";

function countLabel(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

/**
 * Top 5 productos del periodo, ordenados por vistas (decisión del dueño
 * 2026-12-22). Un producto sin miniatura no pinta placeholder (issue 155).
 */
export function StatsTopProducts({ products }: { products: readonly PanelStatsTopProduct[] }) {
  return (
    <PanelCard>
      <h3 className="font-heading text-base font-semibold">Productos más vistos</h3>
      <p className="mt-1 text-sm text-text-muted">
        Los 5 productos con más vistas del periodo.
      </p>
      <ol className="mt-3 flex flex-col divide-y divide-border">
        {products.map((product, index) => (
          <li key={product.productId} className="flex items-center gap-3 py-3">
            <span
              aria-hidden="true"
              className="w-4 shrink-0 text-xs tabular-nums text-text-muted"
            >
              {index + 1}.
            </span>
            {product.thumbUrl ? (
              <img
                src={product.thumbUrl}
                alt=""
                width={40}
                height={40}
                loading="lazy"
                className="size-10 shrink-0 rounded-[var(--radius-sm)] bg-surface-container object-cover"
              />
            ) : null}
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{product.name}</p>
              <p className="text-xs tabular-nums text-text-muted">
                {countLabel(product.productViews, "vista", "vistas")} ·{" "}
                {product.addToCart} al carrito ·{" "}
                {countLabel(product.whatsappOrders, "pedido", "pedidos")}
              </p>
            </div>
          </li>
        ))}
      </ol>
    </PanelCard>
  );
}
