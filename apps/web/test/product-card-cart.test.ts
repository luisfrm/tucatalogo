import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";

import productSource from "../app/routes/product.tsx?raw";
import catalogoSource from "../app/routes/catalogo.tsx?raw";
import productCardSource from "../app/components/product-card.tsx?raw";
import addToCartSource from "../app/components/add-to-cart.tsx?raw";

import { AddToCart } from "../app/components/add-to-cart";
import { CartQtyBadge, ProductCard, type ProductCardData } from "../app/components/product-card";

const product: ProductCardData = {
  id: "p1",
  name: "Botas",
  slug: "botas",
  priceMinor: 4200,
  currency: "USD",
  categorySlug: "calzado",
  sortOrder: 0,
  image: {
    id: "img1",
    alt: "Botas",
    width: 1200,
    height: 1500,
    sortOrder: 0,
    fullUrl: "https://bucket.tucatalogo.live/full.webp",
    thumbUrl: "https://bucket.tucatalogo.live/thumb.webp",
  },
  whatsappUrl: "https://wa.me/584121234567?text=Hola%20Botas",
  priceLabel: "42,00 US$",
};

function renderElement(path: string, element: ReactElement): string {
  const router = createMemoryRouter([{ path, element }], { initialEntries: [path] });
  return renderToStaticMarkup(createElement(RouterProvider, { router }));
}

function renderCard(overrides: Partial<ProductCardData> = {}, siteId: string | null = null): string {
  return renderElement(
    "/catalogo",
    createElement(ProductCard, {
      product: { ...product, ...overrides },
      siteId,
      storeSlug: "luna",
      categoryLabel: "Calzado",
    }),
  );
}

describe("reestructura de la product card (#92)", () => {
  it("deja el enlace para imagen, título y precio y los botones fuera del ancla", () => {
    const html = renderCard();

    // El enlace conserva el productHref con ?siteId en dev/local.
    expect(html).toMatch(/<a[^>]*href="\/producto\/botas"/);
    const siteHtml = renderCard({}, "luna");
    expect(siteHtml).toMatch(/<a[^>]*href="\/producto\/botas\?siteId=luna"/);

    // Ningún <button> dentro de un <a> (ni ancla dentro de ancla).
    expect(html).not.toMatch(/<a\b[^>]*>(?:(?!<\/a>)[\s\S])*<button\b/);
    expect(html).not.toMatch(/<a\b[^>]*>(?:(?!<\/a>)[\s\S])*<a\b/);

    // El enlace de la card no contiene los botones de acción.
    const linkMatch = html.match(/<a[^>]*href="\/producto\/botas"[^>]*>([\s\S]*?)<\/a>/);
    expect(linkMatch).not.toBeNull();
    const linkInner = linkMatch?.[1] ?? "";
    expect(linkInner).toContain("Botas");
    expect(linkInner).toContain("42,00 US$");
    expect(linkInner).toContain("thumb.webp");
    expect(linkInner).not.toContain("Agregar Botas al carrito");
    expect(linkInner).not.toContain("Pedir Botas por WhatsApp");

    // Los botones quedan como hermanos después del enlace, con foco visible.
    const linkEnd = html.indexOf("</a>");
    const whatsappIndex = html.indexOf('aria-label="Pedir Botas por WhatsApp"');
    const addIndex = html.indexOf('aria-label="Agregar Botas al carrito"');
    expect(whatsappIndex).toBeGreaterThan(linkEnd);
    expect(addIndex).toBeGreaterThan(linkEnd);
    expect(html).toContain("focus-visible:ring-[var(--color-ring)]");
  });

  it("pinta el botón de WhatsApp con el icono de Tabler y target/rel seguros", () => {
    const html = renderCard();
    const tag = html.match(/<a[^>]*aria-label="Pedir Botas por WhatsApp"[^>]*>/)?.[0] ?? "";

    expect(tag).toContain(`href="${product.whatsappUrl}"`);
    expect(tag).toContain('target="_blank"');
    expect(tag).toContain('rel="noopener noreferrer"');
    expect(tag).toContain("size-11");
    expect(tag).toContain("sm:size-10");
    expect(html).toContain("tabler-icon-brand-whatsapp");
    expect(html).toContain('aria-hidden="true"');
    expect(productCardSource).toContain('from "@tabler/icons-react"');
    expect(productCardSource).toContain("IconBrandWhatsapp");
  });

  it("sin whatsappUrl no existe el botón de WhatsApp y la card mantiene el +", () => {
    const html = renderCard({ whatsappUrl: null });

    expect(html).not.toContain("wa.me");
    expect(html).not.toContain("Pedir Botas por WhatsApp");
    expect(html).not.toContain("tabler-icon-brand-whatsapp");
    expect(html).toContain('aria-label="Agregar Botas al carrito"');
    expect(html).toContain("href=\"/producto/botas\"");
    expect(html).toContain("42,00 US$");
  });

  it("el botón + suma 1 al store y avisa con toast sin abrir la hoja, sin depender del carrito en SSR (#151)", () => {
    const html = renderCard();
    const tag = html.match(/<button[^>]*aria-label="Agregar Botas al carrito"[^>]*>/)?.[0] ?? "";

    expect(tag).toContain("size-11");
    expect(tag).toContain("sm:size-10");
    expect(tag).toContain("relative");
    expect(html).toContain("tabler-icon-plus");
    expect(html).not.toContain("data-cart-badge");

    expect(productCardSource).toContain("useCart(");
    expect(productCardSource).toContain("addItem(");
    expect(productCardSource).toContain("notifyCartAdded()");
    expect(productCardSource).not.toContain("openCartSheet");
    expect(productCardSource).toContain("product.whatsappUrl");
  });

  it("botones redondos WhatsApp y + con borde sutil border-border del tema (#121)", () => {
    const html = renderCard();
    const whatsappTag = html.match(/<a[^>]*aria-label="Pedir Botas por WhatsApp"[^>]*>/)?.[0] ?? "";
    const addTag = html.match(/<button[^>]*aria-label="Agregar Botas al carrito"[^>]*>/)?.[0] ?? "";

    for (const tag of [whatsappTag, addTag]) {
      expect(tag).toContain("border-[length:var(--border-width)]");
      expect(tag).toContain("border-border");
      expect(tag).not.toContain("border-transparent");
      expect(tag).toContain("rounded-full");
      expect(tag).toContain("size-11");
      expect(tag).toContain("sm:size-10");
      expect(tag).toContain("focus-visible:ring-[var(--color-ring)]");
    }
    expect(whatsappTag).toContain("bg-[var(--color-whatsapp)]");
    expect(whatsappTag).toContain("text-[var(--color-on-whatsapp)]");
    expect(addTag).toContain("bg-[var(--color-primary)]");
    expect(addTag).toContain("text-[var(--color-on-primary)]");
    expect(html).not.toContain("shadow");
    expect(productCardSource).not.toContain("border-transparent");
    expect(productCardSource).toMatch(
      /CARD_ACTION_CLASSES\s*=\s*\n?\s*"[^"]*border-\[length:var\(--border-width\)\] border-border/,
    );
  });

  it("exige storeSlug obligatorio y falla explícitamente si falta la tienda en las rutas", () => {
    expect(productCardSource).toContain("storeSlug: string;");
    expect(productCardSource).toContain("useCart(storeSlug)");
    expect(productCardSource).not.toContain("storeSlug = null");
    expect(productCardSource).not.toContain("storeSlug ??");

    expect(catalogoSource).toContain("throw new Error(");
    expect(productSource).toContain("throw new Error(");
    expect(catalogoSource).not.toContain("root?.store?.slug ?? null");
    expect(productSource).not.toContain("root?.store?.slug ?? null");
  });
});

describe("badge de cantidad por producto (#92)", () => {
  it("con qty > 0 pinta el número blanco sobre --color-danger", () => {
    const html = renderToStaticMarkup(createElement(CartQtyBadge, { qty: 3 }));

    expect(html).toContain("data-cart-badge");
    expect(html).toContain("bg-[var(--color-danger)]");
    expect(html).toContain("text-[var(--color-text-inverse)]");
    expect(html).toContain("absolute");
    expect(html).toContain("rounded-full");
    expect(html).toMatch(/>3<\/span>/);
  });

  it("con qty 0 no pinta nada", () => {
    const html = renderToStaticMarkup(createElement(CartQtyBadge, { qty: 0 }));
    expect(html).toBe("");
  });

  it("la card usa el badge junto al + solo con la cantidad del producto en el carrito", () => {
    expect(productCardSource).toContain("CartQtyBadge");
    expect(productCardSource).toContain("qty={");
    expect(productCardSource).toMatch(/items\.find\(\s*\(item\)\s*=>\s*item\.id === product\.id\s*\)/);
  });
});

describe("ficha: «Agregar al carrito» con cantidad (#92)", () => {
  const cartProduct = {
    id: "p1",
    slug: "botas",
    name: "Botas",
    priceMinor: 4200,
    currency: "USD" as const,
    image: "https://bucket.tucatalogo.live/thumb.webp",
  };

  it("pinta stepper 1-99 junto al botón y arranca en 1 con − deshabilitado", () => {
    const html = renderToStaticMarkup(
      createElement(AddToCart, { product: cartProduct, storeSlug: "luna" }),
    );

    expect(html).toContain("Agregar al carrito");
    expect(html).toContain('aria-label="Disminuir cantidad de Botas"');
    expect(html).toContain('aria-label="Aumentar cantidad de Botas"');
    expect(html).toMatch(/>1<\/span>/);
    const minus = html.match(/<button[^>]*aria-label="Disminuir cantidad de Botas"[^>]*>/)?.[0] ?? "";
    const plus = html.match(/<button[^>]*aria-label="Aumentar cantidad de Botas"[^>]*>/)?.[0] ?? "";
    expect(minus).toContain("size-10");
    expect(minus).toContain('disabled=""');
    expect(plus).toContain("size-10");
    expect(plus).not.toContain('disabled=""');
    expect(html).toContain("tabler-icon-minus");
    expect(html).toContain("tabler-icon-plus");
    expect(html).toContain("focus-visible:ring-[var(--color-ring)]");
  });

  it("agrega qty unidades al store (tope 99) y avisa con toast sin abrir la hoja (#151)", () => {
    expect(addToCartSource).toContain("useCart(");
    expect(addToCartSource).toContain("addItem(");
    expect(addToCartSource).toContain("notifyCartAdded()");
    expect(addToCartSource).not.toContain("openCartSheet");
    expect(addToCartSource).toContain("CART_QTY_MIN");
    expect(addToCartSource).toContain("CART_QTY_MAX");
    expect(addToCartSource).toContain('from "@tabler/icons-react"');
    expect(addToCartSource).toMatch(/addItem\([^)]*,\s*qty\)/);
  });

  it("la ficha monta «Agregar al carrito» sin tocar el CTA de WhatsApp ni los loaders", () => {
    expect(productSource).toContain("<AddToCart");
    expect(productSource).toContain("Pedir por WhatsApp");
    expect(productSource).toContain("resolveWhatsappLink(product.whatsappUrl)");
    expect(productSource).toContain('<a href={whatsapp} target="_blank" rel="noopener noreferrer">');
    expect(productSource).toContain("storeSlug={store.slug}");
    expect(catalogoSource).toContain("storeSlug={store.slug}");
    // El CTA de WhatsApp de la ficha conserva su SVG inline (no se extrae).
    expect(productSource).toContain("M12.04 2C6.58 2 2.13 6.45 2.13 11.91");
  });

  it("usa solo tokens del tema en los componentes nuevos", () => {
    for (const source of [productCardSource, addToCartSource]) {
      expect(source).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      expect(source).not.toMatch(/\b(?:bg|text|border)-(?:gray|slate|zinc|neutral|stone|red|green)-/);
      expect(source).not.toMatch(/\b(?:bg|text)-black\b/);
      expect(source).not.toContain("fetch(");
      expect(source).not.toContain("window.location");
    }
  });
});
