import { useSyncExternalStore } from "react";

/**
 * Estado UI de la hoja lateral del carrito del storefront (issue #94).
 *
 * Vive fuera de React para que la hoja pueda abrirse con `openCartSheet()`
 * sin prop-drilling. Hoy solo la abre el FAB de `root`: la card y la ficha
 * avisan con toast (`notifyCartAdded`, issue 151) sin abrirla. SSR-safe: `getServerSnapshot` siempre devuelve `false`, así
 * el servidor y la primera pintura no dependen del estado del cliente.
 */
export interface CartUiStore {
  subscribe(listener: () => void): () => void;
  getSnapshot(): boolean;
  getServerSnapshot(): boolean;
  open(): void;
  close(): void;
  toggle(): void;
  setOpen(open: boolean): void;
}

export function createCartUiStore(initialOpen = false): CartUiStore {
  let open = initialOpen;
  const listeners = new Set<() => void>();

  function setOpen(next: boolean): void {
    if (next === open) return;
    open = next;
    for (const listener of [...listeners]) listener();
  }

  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot() {
      return open;
    },
    getServerSnapshot() {
      return false;
    },
    open() {
      setOpen(true);
    },
    close() {
      setOpen(false);
    },
    toggle() {
      setOpen(!open);
    },
    setOpen,
  };
}

const defaultCartUiStore = createCartUiStore(false);

export function subscribeCartSheet(listener: () => void): () => void {
  return defaultCartUiStore.subscribe(listener);
}

export function getCartSheetSnapshot(): boolean {
  return defaultCartUiStore.getSnapshot();
}

export function getCartSheetServerSnapshot(): boolean {
  return defaultCartUiStore.getServerSnapshot();
}

export function openCartSheet(): void {
  defaultCartUiStore.open();
}

export function closeCartSheet(): void {
  defaultCartUiStore.close();
}

export function toggleCartSheet(): void {
  defaultCartUiStore.toggle();
}

export function setCartSheetOpen(open: boolean): void {
  defaultCartUiStore.setOpen(open);
}

export function useCartSheetOpen(): boolean {
  return useSyncExternalStore(
    subscribeCartSheet,
    getCartSheetSnapshot,
    getCartSheetServerSnapshot,
  );
}
