import type { PublicProductCard } from "@tucatalogo/types";
import { Link } from "react-router";

import { humanizeCategorySlug, productHref } from "~/lib/urls";

import { StoreImage } from "./store-image";

export interface ProductCardData extends PublicProductCard {
  /** Formatted in the loader with the store currency. */
  priceLabel: string;
}

/** Tarjeta de producto del layout vitrina con tokens semánticos del tema. */
export function ProductCard({
  product,
  siteId,
  headingTag = "h2",
}: {
  product: ProductCardData;
  siteId: string | null;
  headingTag?: "h2" | "h3";
}) {
  const Heading = headingTag;

  return (
    <Link
      to={productHref(product.slug, { siteId })}
      className="group flex h-full flex-col overflow-hidden rounded-[var(--radius-card,var(--radius-lg))] border-[length:var(--border-width)] border-border bg-surface shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-primary hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--color-bg)]"
    >
      <div className="relative aspect-[4/5] w-full overflow-hidden bg-surface-2">
        {product.image ? (
          <StoreImage
            image={product.image}
            sizes="(min-width: 1024px) 30vw, 50vw"
            className="transition-transform duration-300 ease-out group-hover:scale-[1.03]"
          />
        ) : (
          <span className="flex h-full items-center justify-center px-2 text-center text-xs text-text-muted">
            Sin imagen
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col justify-between gap-3 p-3 sm:p-4">
        <div className="flex flex-col gap-1">
          {product.categorySlug ? (
            <span className="text-xs font-semibold tracking-wide text-accent uppercase">
              {humanizeCategorySlug(product.categorySlug)}
            </span>
          ) : null}
          <Heading className="line-clamp-2 font-heading text-sm font-semibold leading-snug tracking-[var(--tracking-heading,normal)] text-text sm:text-base">
            {product.name}
          </Heading>
        </div>
        <p className="font-heading text-base font-semibold tabular-nums text-price">
          {product.priceLabel}
        </p>
      </div>
    </Link>
  );
}
