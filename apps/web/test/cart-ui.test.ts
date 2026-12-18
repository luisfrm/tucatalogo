import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import {
  closeCartSheet,
  createCartUiStore,
  getCartSheetServerSnapshot,
  getCartSheetSnapshot,
  openCartSheet,
  setCartSheetOpen,
  subscribeCartSheet,
  toggleCartSheet,
  useCartSheetOpen,
} from "../app/lib/cart-ui";

describe("estado UI de la hoja del carrito (#94)", () => {
  it("abre, cierra y alterna notificando a los suscriptores", () => {
    const store = createCartUiStore();
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);

    expect(store.getSnapshot()).toBe(false);
    expect(store.getServerSnapshot()).toBe(false);

    store.open();
    expect(store.getSnapshot()).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);

    // Abrir de nuevo cuando ya está abierta no notifica.
    store.open();
    expect(listener).toHaveBeenCalledTimes(1);

    store.toggle();
    expect(store.getSnapshot()).toBe(false);
    expect(listener).toHaveBeenCalledTimes(2);

    store.toggle();
    expect(store.getSnapshot()).toBe(true);
    store.close();
    expect(store.getSnapshot()).toBe(false);
    expect(listener).toHaveBeenCalledTimes(4);

    unsubscribe();
    store.open();
    expect(listener).toHaveBeenCalledTimes(4);
  });

  it("setOpen sincroniza con Radix y evita notificar si el valor no cambia", () => {
    const store = createCartUiStore(false);
    const listener = vi.fn();
    store.subscribe(listener);

    store.setOpen(false);
    expect(listener).not.toHaveBeenCalled();

    store.setOpen(true);
    expect(store.getSnapshot()).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);

    store.setOpen(false);
    expect(store.getSnapshot()).toBe(false);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("expone funciones de módulo reutilizables fuera del FAB (p. ej. la card #92)", () => {
    expect(getCartSheetSnapshot()).toBe(false);
    openCartSheet();
    expect(getCartSheetSnapshot()).toBe(true);
    expect(typeof subscribeCartSheet).toBe("function");
    closeCartSheet();
    toggleCartSheet();
    expect(getCartSheetSnapshot()).toBe(true);
    setCartSheetOpen(false);
    expect(getCartSheetSnapshot()).toBe(false);
  });

  it("el snapshot de servidor siempre es cerrado, aunque el cliente esté abierto", () => {
    openCartSheet();
    try {
      expect(getCartSheetSnapshot()).toBe(true);
      expect(getCartSheetServerSnapshot()).toBe(false);

      function Probe() {
        const open = useCartSheetOpen();
        return createElement("span", { "data-cart-open": String(open) });
      }

      expect(renderToStaticMarkup(createElement(Probe))).toBe(
        '<span data-cart-open="false"></span>',
      );
    } finally {
      closeCartSheet();
    }
  });
});
