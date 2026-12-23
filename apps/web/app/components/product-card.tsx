import { IconBrandWhatsapp, IconPlus } from "@tabler/icons-react";
import type { PublicProductCard } from "@tucatalogo/types";
import { Link } from "react-router";

import { CART_QTY_MAX, useCart } from "~/lib/cart-store";
import { notifyCartAdded } from "~/lib/cart-toast";
import { trackAddToCart } from "~/lib/store-events";
import { humanizeCategorySlug, productHref } from "~/lib/urls";
import { resolveWhatsappLink } from "~/lib/whatsapp";

import { StoreImage } from "./store-image";

export interface ProductCardData extends PublicProductCard {
  /** Formatted in the loader with the store currency. */
  priceLabel: string;
}

/**
 * Badge flotante con la cantidad de un producto en el carrito (#92):
 * número blanco sobre `--color-danger`, solo con `qty > 0`.
 */
export function CartQtyBadge({ qty }: { qty: number }) {
  if (qty <= 0) return null;
  const visibleQty = Math.min(qty, CART_QTY_MAX);
  return (
    <span
      data-cart-badge=""
      aria-hidden="true"
      className="pointer-events-none absolute -top-1 -right-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--color-danger)] px-1 font-body text-xs leading-none font-semibold text-[var(--color-text-inverse)] tabular-nums"
    >
      {visibleQty}
    </span>
  );
}

/**
 * Tarjeta de producto del layout vitrina con tokens semánticos del tema:
 * enlace con imagen inset, fila título/precio y línea secundaria de categoría;
 * fuera del enlace, botones icono-solo de WhatsApp (si hay `whatsappUrl`) y `+`
 * para sumar 1 unidad al carrito con aviso por toast, sin abrir la hoja (#92; la hoja solo se abre desde el FAB).
 */
const CARD_ACTION_CLASSES =
  "inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full border-[length:var(--border-width)] border-border transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--color-bg)] sm:size-10";

export function ProductCard({
  product,
  siteId,
  storeSlug,
  headingTag = "h2",
  categoryLabel = null,
  sizes = "(min-width: 1024px) 25vw, 50vw",
}: {
  product: ProductCardData;
  siteId: string | null;
  /** Slug de la tienda para el store del carrito (`useCart`). */
  storeSlug: string;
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
  const whatsapp = resolveWhatsappLink(product.whatsappUrl);
  const cart = useCart(storeSlug);
  const quantity = cart.items.find((item) => item.id === product.id)?.qty ?? 0;

  const handleAddToCart = () => {
    cart.addItem({
      id: product.id,
      slug: product.slug,
      name: product.name,
      priceMinor: product.priceMinor,
      currency: product.currency,
      image: product.image?.thumbUrl ?? null,
    });
    notifyCartAdded();
    // Analítica fire-and-forget (issue 154): 1 evento por clic, nunca bloquea el carrito.
    try {
      trackAddToCart(product.id, { siteId });
    } catch {
      // Sin efecto visible para el usuario.
    }
  };

  return (
    <article className="relative flex h-full flex-col rounded-[var(--radius-card)] border-[length:var(--border-width)] border-border bg-surface p-2 transition-colors duration-150 hover:border-primary sm:p-3">
      <Link
        to={productHref(product.slug, { siteId })}
        className="flex flex-1 flex-col gap-2 rounded-[var(--radius-card)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--color-bg)]"
      >
        <div className="relative aspect-[3/4] w-full overflow-hidden rounded-[var(--radius-card)] bg-surface-container">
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

      <div className="absolute top-3 right-3 flex items-center gap-1.5 sm:top-4 sm:right-4">
        {whatsapp ? (
          <a
            href={whatsapp}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Pedir ${product.name} por WhatsApp`}
            className={`${CARD_ACTION_CLASSES} bg-[var(--color-whatsapp)] text-[var(--color-on-whatsapp)] hover:opacity-90`}
          >
            <IconBrandWhatsapp aria-hidden="true" focusable="false" className="size-5" />
          </a>
        ) : null}
        <button
          type="button"
          aria-label={`Agregar ${product.name} al carrito`}
          onClick={handleAddToCart}
          className={`${CARD_ACTION_CLASSES} relative bg-[var(--color-primary)] text-[var(--color-on-primary)] hover:bg-[var(--color-primary-hover)]`}
        >
          <IconPlus aria-hidden="true" focusable="false" className="size-5" />
          <CartQtyBadge qty={quantity} />
        </button>
      </div>
    </article>
  );
}
