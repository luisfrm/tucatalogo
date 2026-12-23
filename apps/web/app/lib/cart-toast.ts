import { toast } from "sonner";

/** Copy del aviso al agregar al carrito desde la card o la ficha (#151). */
export const CART_ADDED_MESSAGE = "Producto agregado al carrito.";

/** Id estable: agregar varias veces seguidas reemplaza el aviso en vez de apilarlo. */
const CART_ADDED_TOAST_ID = "cart-added";

/**
 * Avisa con toast de que el producto se agregó, sin abrir la hoja del carrito
 * (la hoja solo se abre desde el FAB). Lo pinta `StorefrontToaster`.
 */
export function notifyCartAdded(): void {
  toast.success(CART_ADDED_MESSAGE, { id: CART_ADDED_TOAST_ID });
}
