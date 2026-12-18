import { forwardRef, type ButtonHTMLAttributes } from "react";
import { IconShoppingBag } from "@tabler/icons-react";
import { Button } from "@tucatalogo/ui";

/**
 * Etiqueta accesible del FAB: con 0 unidades no anuncia cantidades; con N
 * unidades indica el total de artículos del carrito.
 */
export function cartFabLabel(totalUnits: number): string {
  if (totalUnits <= 0) return "Ver carrito";
  return `Ver carrito, ${totalUnits} ${totalUnits === 1 ? "artículo" : "artículos"}`;
}

export interface CartFabButtonProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children" | "type"> {
  totalUnits: number;
}

/**
 * Botón flotante del carrito del storefront (#94).
 *
 * - `fixed` abajo-derecha con target de 56px (≥ 44px) y `z-40`: por debajo de
 *   `NavigationProgress` (`z-[60]`) y del `Dialog` (`z-50`).
 * - Icono de bolsa de Tabler (`aria-hidden`), nombre accesible en
 *   `aria-label` y badge con el total de unidades solo cuando hay items.
 * - Presentacional: el estado del carrito y la apertura los gestiona
 *   `StorefrontCart` (`useCart` + `useCartSheetOpen`).
 */
export const CartFabButton = forwardRef<HTMLButtonElement, CartFabButtonProps>(
  function CartFabButton({ totalUnits, ...props }, ref) {
    return (
      <Button
        ref={ref}
        {...props}
        type="button"
        variant="primary"
        size="icon"
        rounded="full"
        aria-label={cartFabLabel(totalUnits)}
        className="fixed right-4 bottom-4 z-40 size-14 border-border shadow-[var(--shadow-lg)] sm:size-14"
      >
        <IconShoppingBag aria-hidden="true" focusable="false" className="size-6" />
        {totalUnits > 0 ? (
          <span
            data-cart-badge=""
            aria-hidden="true"
            className="pointer-events-none absolute -top-1 -right-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--color-danger)] px-1 font-body text-xs leading-none font-semibold text-[var(--color-text-inverse)] tabular-nums"
          >
            {totalUnits}
          </span>
        ) : null}
      </Button>
    );
  },
);
