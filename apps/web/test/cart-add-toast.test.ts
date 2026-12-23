import type * as React from "react";
import { createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  toastSuccess: vi.fn(),
  openCartSheet: vi.fn(),
  addItem: vi.fn(),
  stateOverride: null as unknown[] | null,
}));

vi.mock("sonner", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return { ...actual, toast: { success: mocks.toastSuccess } };
});

vi.mock("~/lib/cart-ui", () => ({
  openCartSheet: mocks.openCartSheet,
  closeCartSheet: vi.fn(),
  useCartSheetOpen: () => false,
}));

vi.mock("~/lib/cart-store", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return {
    ...actual,
    useCart: () => ({ items: [], addItem: mocks.addItem }),
  };
});

// AddToCart usa `useState` para el stepper. Para invocar su handler fuera de
// un renderer con DOM, `useState` solo se sustituye mientras dura la llamada
// directa a `AddToCart` (ver `callWithStepperQty`); el resto usa el real.
vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof React>();
  return {
    ...actual,
    useState: ((initial: unknown) =>
      mocks.stateOverride ?? actual.useState(initial)) as typeof actual.useState,
  };
});

/** Ejecuta `render` con el estado del stepper fijado en `qty` y lo restaura al salir. */
function callWithStepperQty<T>(qty: number, render: () => T): T {
  mocks.stateOverride = [qty, vi.fn()];
  try {
    return render();
  } finally {
    mocks.stateOverride = null;
  }
}

import { AddToCart } from "../app/components/add-to-cart";
import { ProductCard, type ProductCardData } from "../app/components/product-card";
import { CART_ADDED_MESSAGE, notifyCartAdded } from "../app/lib/cart-toast";

type AnyProps = Record<string, unknown> & { children?: ReactNode };

/** Busca en el árbol de elementos (sin renderizar componentes) el primero que cumpla `match`. */
function findElement(node: ReactNode, match: (props: AnyProps) => boolean): ReactElement<AnyProps> | null {
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findElement(child as ReactNode, match);
      if (found) return found;
    }
    return null;
  }
  if (!isValidElement<AnyProps>(node)) return null;
  if (match(node.props)) return node;
  return findElement(node.props.children, match);
}

const card: ProductCardData = {
  id: "p1",
  name: "Botas",
  slug: "botas",
  priceMinor: 4200,
  currency: "USD",
  categorySlug: null,
  sortOrder: 0,
  image: null,
  whatsappUrl: null,
  priceLabel: "42,00 US$",
};

const cartProduct = {
  id: "p1",
  slug: "botas",
  name: "Botas",
  priceMinor: 4200,
  currency: "USD" as const,
  image: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.stateOverride = null;
});

describe("toast al agregar al carrito (#151)", () => {
  it("notifyCartAdded muestra «Producto agregado al carrito.» con id estable (reemplaza sin apilar)", () => {
    expect(CART_ADDED_MESSAGE).toBe("Producto agregado al carrito.");
    notifyCartAdded();
    notifyCartAdded();
    expect(mocks.toastSuccess).toHaveBeenCalledTimes(2);
    const [message, options] = mocks.toastSuccess.mock.calls[0] ?? [];
    expect(message).toBe("Producto agregado al carrito.");
    expect(options).toMatchObject({ id: expect.any(String) });
    expect(mocks.toastSuccess.mock.calls[1]?.[1]).toEqual(options);
  });

  it("ProductCard: el + agrega 1 unidad, muestra el toast y NO abre la hoja", () => {
    const tree = ProductCard({ product: card, siteId: null, storeSlug: "luna" });
    const button = findElement(tree, (props) => props["aria-label"] === "Agregar Botas al carrito");
    expect(button).not.toBeNull();

    (button?.props.onClick as () => void)();

    expect(mocks.addItem).toHaveBeenCalledTimes(1);
    expect(mocks.addItem.mock.calls[0]?.[0]).toMatchObject({ id: "p1", slug: "botas" });
    // Sin segundo argumento: `addItem` suma 1 por defecto.
    expect(mocks.addItem.mock.calls[0]?.[1]).toBeUndefined();
    expect(mocks.toastSuccess).toHaveBeenCalledWith("Producto agregado al carrito.", expect.any(Object));
    expect(mocks.openCartSheet).not.toHaveBeenCalled();
  });

  it("AddToCart: agrega qty unidades, muestra el toast y NO abre la hoja", () => {
    const tree = callWithStepperQty(7, () => AddToCart({ product: cartProduct, storeSlug: "luna" }));
    // El override de `useState` no sobrevive a la llamada.
    expect(mocks.stateOverride).toBeNull();
    const button = findElement(tree, (props) => props.children === "Agregar al carrito");
    expect(button).not.toBeNull();

    (button?.props.onClick as () => void)();

    expect(mocks.addItem).toHaveBeenCalledTimes(1);
    expect(mocks.addItem.mock.calls[0]?.[1]).toBe(7);
    expect(mocks.toastSuccess).toHaveBeenCalledWith("Producto agregado al carrito.", expect.any(Object));
    expect(mocks.openCartSheet).not.toHaveBeenCalled();
  });

  it("el SSR de la card y la ficha no pinta markup de Sonner", () => {
    // Render real (useState de React, sin override) de la ficha y de la card en router.
    const fichaHtml = renderToStaticMarkup(
      createElement(AddToCart, { product: cartProduct, storeSlug: "luna" }),
    );
    expect(fichaHtml).toContain("Agregar al carrito");

    const router = createMemoryRouter(
      [
        {
          path: "/catalogo",
          element: createElement(ProductCard, { product: card, siteId: null, storeSlug: "luna" }),
        },
      ],
      { initialEntries: ["/catalogo"] },
    );
    const cardHtml = renderToStaticMarkup(createElement(RouterProvider, { router }));
    expect(cardHtml).toContain('aria-label="Agregar Botas al carrito"');

    for (const html of [fichaHtml, cardHtml]) {
      expect(html).not.toContain("data-sonner-toaster");
      expect(html).not.toContain("data-sonner-toast");
      expect(html).not.toContain(CART_ADDED_MESSAGE);
    }
  });
});
