import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createMemoryRouter, RouterProvider } from "react-router";
import { buildCartWhatsappUrl, formatPriceMinor } from "@tucatalogo/shared";
import { Dialog } from "@tucatalogo/ui";
import { describe, expect, it, vi } from "vitest";

import type { CartItem } from "../app/lib/cart-store";
import { decrementCartItem, removeCartItem } from "../app/lib/cart-store";
import type { StoreSummary } from "../app/lib/store-context";
import { CartSheetContent } from "../app/components/cart-sheet";

import cartSheetSource from "../app/components/cart-sheet.tsx?raw";

const baseStore: StoreSummary = {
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

const sandalia: CartItem = {
  id: "prod-sandalia",
  slug: "sandalia-roja",
  name: "Sandalia roja",
  priceMinor: 1200,
  currency: "USD",
  image: "https://bucket.example/media/sandalia.webp",
  qty: 2,
};

const bolso: CartItem = {
  id: "prod-bolso",
  slug: "bolso-negro",
  name: "Bolso negro",
  priceMinor: 500,
  currency: "USD",
  image: null,
  qty: 1,
};

const noop = vi.fn();

function renderSheet(overrides: {
  items?: readonly CartItem[];
  store?: StoreSummary;
  siteId?: string | null;
} = {}): string {
  const element = createElement(
    Dialog,
    { open: true },
    createElement(CartSheetContent, {
      items: overrides.items ?? [sandalia, bolso],
      store: overrides.store ?? baseStore,
      siteId: overrides.siteId === undefined ? "luna" : overrides.siteId,
      onIncrement: noop,
      onDecrement: noop,
      onRemove: noop,
      onClose: noop,
    }),
  );
  const router = createMemoryRouter([{ path: "*", element }], {
    initialEntries: ["/catalogo"],
  });
  return renderToStaticMarkup(createElement(RouterProvider, { router }));
}

function buttonTag(html: string, ariaLabel: string): string {
  const escaped = ariaLabel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return html.match(new RegExp(`<button[^>]*aria-label="${escaped}"[^>]*>`))?.[0] ?? "";
}

describe("hoja lateral del carrito con items (#94)", () => {
  it("muestra thumb, nombre, precio formateado, stepper con aria-labels, papelera y total", () => {
    const html = renderSheet();
    const linePrice = formatPriceMinor(1200, "USD", "es");
    const total = formatPriceMinor(1200 * 2 + 500, "USD", "es");

    expect(html).toContain("Mi carrito");
    expect(html).toContain('aria-label="Cerrar"');
    expect(html).toContain("Sandalia roja");
    expect(html).toContain("Bolso negro");
    expect(html).toContain('src="https://bucket.example/media/sandalia.webp"');
    expect(html).toContain("Sin imagen");
    expect(html).toContain(linePrice);
    expect(html).toContain(">2</span>");
    expect(html).toContain(">1</span>");
    expect(html).toContain("Total");
    expect(html).toContain(total);
    expect(html).toContain(`>3</span>`);
    expect(html).toContain("flex-1 overflow-y-auto");

    // Cantidades con texto sr-only, no aria-label sobre span genérico.
    expect(html).not.toContain('aria-label="Cantidad de Sandalia roja: 2"');
    expect(html).not.toContain('aria-label="Bolso negro: 1"');
    expect(html).not.toContain('aria-label="3 artículos"');
    expect(html).toContain("Cantidad de Sandalia roja: 2");
    expect(html).toContain("Cantidad de Bolso negro: 1");
    expect(html).toContain("3 artículos");

    const minusSandalia = buttonTag(html, "Disminuir cantidad de Sandalia roja");
    expect(minusSandalia).toContain("size-10");
    expect(minusSandalia).not.toContain('disabled=""');
    const minusBolso = buttonTag(html, "Disminuir cantidad de Bolso negro");
    expect(minusBolso).toContain("size-10");
    expect(minusBolso).toContain('disabled=""');

    const plusSandalia = buttonTag(html, "Aumentar cantidad de Sandalia roja");
    expect(plusSandalia).toContain("size-10");
    expect(plusSandalia).not.toContain('disabled=""');
    const trashSandalia = buttonTag(html, "Quitar Sandalia roja del carrito");
    expect(trashSandalia).toContain("size-10");
  });

  it("deshabilita + en la cantidad máxima (99) y no permite superarla", () => {
    const html = renderSheet({ items: [{ ...bolso, qty: 99 }] });
    const plus = buttonTag(html, "Aumentar cantidad de Bolso negro");
    const minus = buttonTag(html, "Disminuir cantidad de Bolso negro");

    expect(plus).toContain('disabled=""');
    expect(minus).not.toContain('disabled=""');
  });

  it("recalcula el total entero al decrementar o quitar items", () => {
    const decremented = decrementCartItem([sandalia, bolso], sandalia.id);
    const afterDecrement = renderSheet({ items: decremented });
    expect(afterDecrement).toContain(formatPriceMinor(1200 + 500, "USD", "es"));
    expect(afterDecrement).not.toContain(formatPriceMinor(1200 * 2 + 500, "USD", "es"));

    const removed = removeCartItem(decremented, bolso.id);
    const afterRemove = renderSheet({ items: removed });
    expect(afterRemove).toContain(formatPriceMinor(1200, "USD", "es"));
    expect(afterRemove).not.toContain("Bolso negro");
  });

  it("conecta stepper y papelera con las operaciones del store", () => {
    expect(cartSheetSource).toContain("onDecrement(item.id)");
    expect(cartSheetSource).toContain("onIncrement(item.id)");
    expect(cartSheetSource).toContain("onRemove(item.id)");
    expect(cartSheetSource).toContain("selectTotalUnits");
    expect(cartSheetSource).toContain("selectTotalMinor");
    expect(cartSheetSource).toContain("formatPriceMinor");
    expect(cartSheetSource).toContain("CART_QTY_MIN");
    expect(cartSheetSource).toContain("CART_QTY_MAX");
  });
});

describe("estado vacío de la hoja (#94)", () => {
  it("muestra mensaje en español, CTA «Ver catálogo» con catalogHref y sin «Continuar»", () => {
    const html = renderSheet({ items: [], siteId: "luna" });

    expect(html).toContain("Tu carrito está vacío");
    expect(html).toContain("Ver catálogo");
    expect(html).toContain('href="/catalogo?siteId=luna"');
    expect(html).toContain("Seguir comprando");
    expect(html).not.toContain("Continuar");
    expect(html).not.toContain("wa.me");
    expect(html).not.toContain("Total");
  });

  it("sin siteId el CTA navega a /catalogo y «Seguir comprando» cierra sin navegar", () => {
    const html = renderSheet({ items: [], siteId: null });
    expect(html).toContain('href="/catalogo"');
    const seguir = buttonTag(html, "") || html.match(/<button[^>]*>Seguir comprando<\/button>/)?.[0] || "";
    expect(seguir).toContain('type="button"');
    expect(html).toContain("Seguir comprando");
    expect(cartSheetSource).toContain("<Button");
    expect(cartSheetSource).toContain("onClick={onClose}");
    expect(cartSheetSource).toContain("catalogHref({ siteId })");
  });
});

describe("checkout por WhatsApp de la hoja (#94)", () => {
  it("pinta «Continuar» como enlace wa.me del helper con target y rel seguros", () => {
    const items = [sandalia, bolso];
    const html = renderSheet({ items });
    const url = buildCartWhatsappUrl({
      storeName: baseStore.name,
      whatsappNumber: baseStore.whatsappNumber,
      items: items.map((item) => ({
        qty: item.qty,
        name: item.name,
        priceMinor: item.priceMinor,
        currency: item.currency,
      })),
    });

    expect(url).not.toBeNull();
    expect(html).toContain(`href="${url}"`);
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).toContain("Continuar");
    expect(html).toContain("bg-[var(--color-whatsapp)]");
    expect(html).toContain("tabler-icon-brand-whatsapp");
  });

  it("sin whatsappNumber no pinta «Continuar» ni enlace wa.me", () => {
    const html = renderSheet({
      items: [sandalia],
      store: { ...baseStore, hasWhatsapp: false, whatsappNumber: null },
    });

    expect(html).not.toContain("Continuar");
    expect(html).not.toContain("wa.me");
    expect(html).not.toContain("bg-[var(--color-whatsapp)]");
    expect(html).toContain("Seguir comprando");
  });

  it("con el carrito vacío nunca construye enlace a WhatsApp aunque haya número", () => {
    const html = renderSheet({ items: [] });
    expect(html).not.toContain("wa.me");
    expect(html).not.toContain("Continuar");
  });
});

describe("higiene visual y de tokens de la hoja (#94)", () => {
  it("usa solo tokens del tema y sin la sección «Opción de entrega»", () => {
    expect(cartSheetSource).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(cartSheetSource).not.toMatch(/\b(?:bg|text|border)-(?:gray|slate|zinc|neutral|stone|red|green)-/);
    expect(cartSheetSource).not.toMatch(/\b(?:bg|text)-black\b/);
    expect(cartSheetSource).toContain("var(--radius-");
    expect(cartSheetSource).not.toMatch(/Opci[oó]n de entrega/i);
    expect(cartSheetSource).not.toContain("fetch(");
    expect(cartSheetSource).not.toContain("window.location");
  });
});
