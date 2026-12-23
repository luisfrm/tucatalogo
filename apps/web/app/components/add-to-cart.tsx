import { IconMinus, IconPlus, IconShoppingBag } from "@tabler/icons-react";
import type { Currency } from "@tucatalogo/types";
import { Button } from "@tucatalogo/ui";
import { useState } from "react";

import { CART_QTY_MAX, CART_QTY_MIN, useCart } from "~/lib/cart-store";
import { notifyCartAdded } from "~/lib/cart-toast";
import { trackAddToCart } from "~/lib/store-events";

const STEPPER_BUTTON_CLASSES =
  "inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-md)] border-[length:var(--border-width)] border-border-strong bg-surface text-text transition-colors hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)] disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-40";

const STEPPER_ICON_CLASSES = "size-4";

export interface AddToCartProduct {
  id: string;
  slug: string;
  name: string;
  priceMinor: number;
  currency: Currency;
  /** Thumb de la imagen; `null` si el producto no tiene imagen. */
  image: string | null;
}

/**
 * «Agregar al carrito» con cantidad de la ficha de producto (#92):
 * stepper 1-99 junto al botón; agrega `qty` unidades al store del carrito
 * (respetando el tope de 99 por producto) y avisa con toast, sin abrir la
 * hoja lateral (la hoja solo se abre desde el FAB).
 */
export function AddToCart({
  product,
  storeSlug,
  siteId = null,
}: {
  product: AddToCartProduct;
  storeSlug: string;
  /** `?siteId` de la request (solo dev/local), para el beacon de analítica. */
  siteId?: string | null;
}) {
  const cart = useCart(storeSlug);
  const [qty, setQty] = useState(CART_QTY_MIN);

  const decrease = () => setQty((current) => Math.max(CART_QTY_MIN, current - 1));
  const increase = () => setQty((current) => Math.min(CART_QTY_MAX, current + 1));

  const handleAddToCart = () => {
    const input = {
      id: product.id,
      slug: product.slug,
      name: product.name,
      priceMinor: product.priceMinor,
      currency: product.currency,
      image: product.image,
    };
    cart.addItem(input, qty);
    notifyCartAdded();
    // Analítica fire-and-forget (issue 154): 1 evento por clic (no `qty`),
    // igual que el `+` de la card, para contar intenciones de compra.
    try {
      trackAddToCart(product.id, { siteId });
    } catch {
      // Sin efecto visible para el usuario.
    }
  };

  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
      <div
        role="group"
        aria-label={`Cantidad de ${product.name}`}
        className="inline-flex items-center gap-2"
      >
        <button
          type="button"
          aria-label={`Disminuir cantidad de ${product.name}`}
          disabled={qty <= CART_QTY_MIN}
          onClick={decrease}
          className={STEPPER_BUTTON_CLASSES}
        >
          <IconMinus aria-hidden="true" focusable="false" className={STEPPER_ICON_CLASSES} />
        </button>
        <span
          aria-hidden="true"
          className="min-w-6 text-center font-body text-sm font-semibold text-text tabular-nums"
        >
          {qty}
        </span>
        <span className="sr-only">{`Cantidad de ${product.name}: ${qty}`}</span>
        <button
          type="button"
          aria-label={`Aumentar cantidad de ${product.name}`}
          disabled={qty >= CART_QTY_MAX}
          onClick={increase}
          className={STEPPER_BUTTON_CLASSES}
        >
          <IconPlus aria-hidden="true" focusable="false" className={STEPPER_ICON_CLASSES} />
        </button>
      </div>

      <Button
        type="button"
        variant="primary"
        size="lg"
        fullWidth
        className="sm:w-auto"
        onClick={handleAddToCart}
        leftIcon={<IconShoppingBag aria-hidden="true" focusable="false" className="size-5" />}
      >
        Agregar al carrito
      </Button>
    </div>
  );
}
