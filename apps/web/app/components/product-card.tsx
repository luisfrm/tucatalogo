import type { PublicProductCard } from "@tucatalogo/types";
import { Link } from "react-router";

import { humanizeCategorySlug, productHref } from "~/lib/urls";

import { StoreImage } from "./store-image";

export interface ProductCardData extends PublicProductCard {
  /** Formatted in the loader with the store currency. */
  priceLabel: string;
}

/**
 * Tarjeta de producto del layout vitrina con tokens semánticos del tema:
 * imagen inset con el radio de la card, fila título/precio y línea secundaria
 * con el nombre real de la categoría (fallback: slug humanizado).
 */
export function ProductCard({
  product,
  siteId,
  headingTag = "h2",
  categoryLabel = null,
  sizes = "(min-width: 1024px) 25vw, 50vw",
}: {
  product: ProductCardData;
  siteId: string | null;
  headingTag?: "h2" | "h3";
  /** Nombre real de la categoría resuelto por la ruta; si falta se humaniza el slug. */
  categoryLabel?: string | null;
  /** `sizes` responsive de la grilla que contiene la card. */
  sizes?: string;
}) {
  const Heading = headingTag;
  const resolvedCategoryLabel = product.categorySlug
    ? categoryLabel?.trim() || humanizeCategorySlug(product.categorySlug)
    : null;

  return (
    <Link
      to={productHref(product.slug, { siteId })}
      className="flex h-full flex-col gap-2 overflow-hidden rounded-[var(--radius-card,var(--radius-lg))] border-[length:var(--border-width)] border-border bg-surface p-2 transition-colors duration-150 hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--color-bg)] sm:p-3"
    >
      <div className="relative aspect-[4/5] w-full overflow-hidden rounded-[var(--radius-card,var(--radius-lg))] bg-surface-container">
        {product.image ? (
          <StoreImage image={product.image} sizes={sizes} />
        ) : (
          <span className="flex h-full items-center justify-center px-2 text-center text-xs text-text-muted">
            Sin imagen
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-1">
        <div className="flex items-start justify-between gap-2">
          <Heading className="min-w-0 line-clamp-2 font-body text-sm font-semibold leading-snug text-text sm:text-base">
            {product.name}
          </Heading>
          <p className="shrink-0 whitespace-nowrap font-body text-sm font-semibold leading-snug tabular-nums text-price sm:text-base">
            {product.priceLabel}
          </p>
        </div>
        {resolvedCategoryLabel ? (
          <span className="text-xs leading-4 font-semibold tracking-[0.3px] text-accent">
            {resolvedCategoryLabel}
          </span>
        ) : null}
      </div>
    </Link>
  );
}
