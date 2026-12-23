import type * as React from "react";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { buildCartWhatsappUrl } from "@tucatalogo/shared";
import { STATS_EVENT_BATCH_MAX } from "@tucatalogo/types";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  toastSuccess: vi.fn(),
  addItem: vi.fn(),
  trackAddToCart: vi.fn(),
  trackProductView: vi.fn(),
  trackWhatsappOrder: vi.fn(),
  stateOverride: null as unknown[] | null,
  effects: [] as Array<() => void>,
  captureEffects: false,
}));

vi.mock("sonner", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return { ...actual, toast: { success: mocks.toastSuccess } };
});

vi.mock("~/lib/cart-store", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return { ...actual, useCart: () => ({ items: [], addItem: mocks.addItem }) };
});

vi.mock("~/lib/store-events", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return {
    ...actual,
    trackAddToCart: mocks.trackAddToCart,
    trackProductView: mocks.trackProductView,
    trackWhatsappOrder: mocks.trackWhatsappOrder,
  };
});

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof React>();
  return {
    ...actual,
    useState: ((initial: unknown) =>
      mocks.stateOverride ?? actual.useState(initial)) as typeof actual.useState,
    useEffect: ((effect: () => void, deps?: unknown[]) => {
      if (mocks.captureEffects) {
        mocks.effects.push(effect);
        return;
      }
      actual.useEffect(effect, deps);
    }) as typeof actual.useEffect,
  };
});

import { AddToCart } from "../app/components/add-to-cart";
import { CartSheetContent } from "../app/components/cart-sheet";
import { ProductCard, type ProductCardData } from "../app/components/product-card";
import type { CartItem } from "../app/lib/cart-store";
import type { StoreSummary } from "../app/lib/store-context";
import { createStoreEventsQueue } from "../app/lib/store-events";
import { useTrackProductView } from "../app/lib/use-track-product-view";
import productRouteSource from "../app/routes/product.tsx?raw";
import cartSheetSource from "../app/components/cart-sheet.tsx?raw";

type AnyProps = Record<string, unknown> & { children?: ReactNode };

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
  whatsappUrl: "https://wa.me/584121234567?text=hola",
  priceLabel: "42,00 US$",
};

const store: StoreSummary = {
  slug: "luna",
  name: "Luna",
  logoUrl: null,
  faviconUrl: null,
  appleTouchIconUrl: null,
  currency: "USD",
  hasWhatsapp: true,
  whatsappNumber: "584121234567",
  address: null,
  phone: null,
  bio: null,
};

const items: CartItem[] = [
  { id: "p1", slug: "a", name: "A", priceMinor: 100, currency: "USD", image: null, qty: 3 },
  { id: "p2", slug: "b", name: "B", priceMinor: 200, currency: "USD", image: null, qty: 1 },
  { id: "p3", slug: "c", name: "C", priceMinor: 300, currency: "USD", image: null, qty: 1 },
];

beforeEach(() => {
  vi.clearAllMocks();
  mocks.stateOverride = null;
  mocks.effects = [];
  mocks.captureEffects = false;
});

describe("puntos de disparo de eventos (issue 154)", () => {
  it("ProductCard: el + encola add_to_cart (1 por clic) junto al toast; el enlace de WhatsApp de la card no lleva evento", () => {
    const tree = ProductCard({ product: card, siteId: "luna", storeSlug: "luna" });
    const plus = findElement(tree, (props) => props["aria-label"] === "Agregar Botas al carrito");
    (plus?.props.onClick as () => void)();

    expect(mocks.addItem).toHaveBeenCalledTimes(1);
    expect(mocks.toastSuccess).toHaveBeenCalledTimes(1);
    expect(mocks.trackAddToCart).toHaveBeenCalledWith("p1", { siteId: "luna" });
    expect(mocks.trackAddToCart).toHaveBeenCalledTimes(1);

    const whatsapp = findElement(tree, (props) => props["aria-label"] === "Pedir Botas por WhatsApp");
    expect(whatsapp).not.toBeNull();
    expect(whatsapp?.props.onClick).toBeUndefined();
  });

  it("AddToCart: 1 evento add_to_cart por clic aunque se agreguen qty unidades", () => {
    mocks.stateOverride = [7, vi.fn()];
    const tree = AddToCart({
      product: { id: "p1", slug: "botas", name: "Botas", priceMinor: 4200, currency: "USD", image: null },
      storeSlug: "luna",
      siteId: null,
    });
    mocks.stateOverride = null;
    const button = findElement(tree, (props) => props.children === "Agregar al carrito");
    (button?.props.onClick as () => void)();

    expect(mocks.addItem.mock.calls[0]?.[1]).toBe(7);
    expect(mocks.toastSuccess).toHaveBeenCalledTimes(1);
    expect(mocks.trackAddToCart).toHaveBeenCalledTimes(1);
    expect(mocks.trackAddToCart).toHaveBeenCalledWith("p1", { siteId: null });
  });

  it("si el tracker lanzara, el + y AddToCart siguen agregando y mostrando el toast", () => {
    mocks.trackAddToCart.mockImplementation(() => {
      throw new Error("boom");
    });
    const tree = ProductCard({ product: card, siteId: null, storeSlug: "luna" });
    const plus = findElement(tree, (props) => props["aria-label"] === "Agregar Botas al carrito");
    expect(() => (plus?.props.onClick as () => void)()).not.toThrow();
    expect(mocks.addItem).toHaveBeenCalledTimes(1);
    expect(mocks.toastSuccess).toHaveBeenCalledTimes(1);
  });

  it("CartSheetContent: «Continuar» encola whatsapp_order de los items disponibles y conserva la URL de WhatsApp", () => {
    mocks.captureEffects = true;
    const tree = CartSheetContent({
      items,
      store,
      siteId: "luna",
      availability: { p1: "active", p2: "deleted", p3: "active" },
      onIncrement: vi.fn(),
      onDecrement: vi.fn(),
      onRemove: vi.fn(),
      onClose: vi.fn(),
    });
    const link = findElement(tree, (props) => typeof props.href === "string" && props.href.includes("wa.me"));
    expect(link).not.toBeNull();
    expect(link?.props.href).toBe(
      buildCartWhatsappUrl({
        storeName: "Luna",
        whatsappNumber: "584121234567",
        items: [items[0]!, items[2]!].map((item) => ({
          qty: item.qty,
          name: item.name,
          priceMinor: item.priceMinor,
          currency: item.currency,
        })),
      }),
    );
    expect(link?.props.target).toBe("_blank");

    const event = { defaultPrevented: false, preventDefault: vi.fn() };
    (link?.props.onClick as (event: unknown) => void)(event);

    expect(mocks.trackWhatsappOrder).toHaveBeenCalledTimes(1);
    expect(mocks.trackWhatsappOrder).toHaveBeenCalledWith(["p1", "p3"], { siteId: "luna" });
    // No retrasa ni bloquea la navegación a wa.me.
    expect(event.preventDefault).not.toHaveBeenCalled();
  });

  it("CartSheetContent: el clic central (auxclick botón 1) también encola whatsapp_order; otros botones no", () => {
    mocks.captureEffects = true;
    const tree = CartSheetContent({
      items,
      store,
      siteId: null,
      onIncrement: vi.fn(),
      onDecrement: vi.fn(),
      onRemove: vi.fn(),
      onClose: vi.fn(),
    });
    const link = findElement(tree, (props) => typeof props.href === "string" && props.href.includes("wa.me"));
    const onAuxClick = link?.props.onAuxClick as (event: { button: number }) => void;
    expect(onAuxClick).toBeTypeOf("function");

    onAuxClick({ button: 2 });
    expect(mocks.trackWhatsappOrder).not.toHaveBeenCalled();

    onAuxClick({ button: 1 });
    expect(mocks.trackWhatsappOrder).toHaveBeenCalledTimes(1);
    expect(mocks.trackWhatsappOrder).toHaveBeenCalledWith(["p1", "p2", "p3"], { siteId: null });
  });

  it("AddToCart: si el tracker lanzara, agrega igual y muestra el toast", () => {
    mocks.trackAddToCart.mockImplementation(() => {
      throw new Error("boom");
    });
    mocks.stateOverride = [2, vi.fn()];
    const tree = AddToCart({
      product: { id: "p1", slug: "botas", name: "Botas", priceMinor: 4200, currency: "USD", image: null },
      storeSlug: "luna",
      siteId: null,
    });
    mocks.stateOverride = null;
    const button = findElement(tree, (props) => props.children === "Agregar al carrito");
    expect(() => (button?.props.onClick as () => void)()).not.toThrow();
    expect(mocks.addItem).toHaveBeenCalledTimes(1);
    expect(mocks.toastSuccess).toHaveBeenCalledWith("Producto agregado al carrito.", expect.any(Object));
  });

  it(`whatsappOrder con más de ${STATS_EVENT_BATCH_MAX} productos envía lotes de como máximo ${STATS_EVENT_BATCH_MAX}`, async () => {
    const bodies: Promise<string>[] = [];
    const sendBeacon = vi.fn((_url: string, data: Blob) => {
      bodies.push(data.text());
      return true;
    });
    const queue = createStoreEventsQueue(() => ({ sendBeacon, storage: null }));
    const ids = Array.from({ length: STATS_EVENT_BATCH_MAX * 2 + 7 }, (_, index) => `p${index}`);

    queue.whatsappOrder(ids, { siteId: null });

    const batches = (await Promise.all(bodies)).map(
      (text) => (JSON.parse(text) as { events: { type: string; productId: string }[] }).events,
    );
    expect(batches.map((events) => events.length)).toEqual([STATS_EVENT_BATCH_MAX, STATS_EVENT_BATCH_MAX, 7]);
    expect(batches.flat().map((event) => event.productId)).toEqual(ids);
    expect(batches.flat().every((event) => event.type === "whatsapp_order")).toBe(true);
    expect(queue.pendingCount()).toBe(0);
  });

  it("CartSheetContent: si el tracker lanzara, el clic en «Continuar» no lanza", () => {
    mocks.trackWhatsappOrder.mockImplementation(() => {
      throw new Error("boom");
    });
    const tree = CartSheetContent({
      items,
      store,
      siteId: null,
      onIncrement: vi.fn(),
      onDecrement: vi.fn(),
      onRemove: vi.fn(),
      onClose: vi.fn(),
    });
    const link = findElement(tree, (props) => typeof props.href === "string" && props.href.includes("wa.me"));
    expect(() => (link?.props.onClick as (event: unknown) => void)({ preventDefault: vi.fn() })).not.toThrow();
  });

  it("cart-sheet.tsx solo añade el evento al botón de enviar pedido (un único disparo)", () => {
    // Un único handler compartido por onClick y onAuxClick.
    expect(cartSheetSource.match(/trackWhatsappOrder\(/g)).toHaveLength(1);
    expect(cartSheetSource).not.toMatch(/trackAddToCart|trackProductView/);
  });

  it("useTrackProductView encola product_view en un efecto al montar (nunca en render)", () => {
    mocks.captureEffects = true;
    useTrackProductView("p1", "luna");
    expect(mocks.trackProductView).not.toHaveBeenCalled();
    expect(mocks.effects).toHaveLength(1);
    mocks.effects[0]!();
    expect(mocks.trackProductView).toHaveBeenCalledWith("p1", { siteId: "luna" });
  });

  it("la ficha /producto dispara product_view con el id del producto", () => {
    expect(productRouteSource).toMatch(/useTrackProductView\(product\.id, siteId\)/);
    expect(productRouteSource).toMatch(/<AddToCart[\s\S]*?siteId=\{siteId\}/);
  });
});
