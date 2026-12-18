import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";

import heroCarouselSource from "../app/components/hero-carousel.tsx?raw";
import productCardSource from "../app/components/product-card.tsx?raw";
import productGallerySource from "../app/components/product-gallery.tsx?raw";

import { ProductCard, type ProductCardData } from "../app/components/product-card";
import { ProductGallery } from "../app/components/product-gallery";

const image = {
  id: "img1",
  alt: "Botas",
  width: 1200,
  height: 1500,
  sortOrder: 0,
  fullUrl: "https://bucket.tucatalogo.live/full.webp",
  thumbUrl: "https://bucket.tucatalogo.live/thumb.webp",
};

const product: ProductCardData = {
  id: "p1",
  name: "Botas",
  slug: "botas",
  priceMinor: 4200,
  currency: "USD",
  categorySlug: "calzado",
  sortOrder: 0,
  image,
  whatsappUrl: null,
  priceLabel: "42,00 US$",
};

function renderRoute(path: string, element: ReactElement): string {
  const router = createMemoryRouter([{ path, element }], { initialEntries: [path] });
  return renderToStaticMarkup(createElement(RouterProvider, { router }));
}

const CARD_IMAGE_BOX =
  /<div class="relative aspect-\[3\/4\] w-full overflow-hidden rounded-\[var\(--radius-card\)\] bg-surface-container"><img [^>]*class="h-full w-full object-cover"/;

describe("card del catálogo en proporción 3:4", () => {
  it("la grilla de /catalogo pinta la imagen en un contenedor aspect-[3/4] con object-cover", () => {
    const html = renderRoute(
      "/catalogo",
      createElement(ProductCard, { product, siteId: null, storeSlug: "luna", categoryLabel: "Calzado" }),
    );
    expect(html).toMatch(CARD_IMAGE_BOX);
    expect(html).not.toContain("aspect-[4/5]");
  });

  it("los relacionados de la ficha usan la misma proporción 3:4", () => {
    const html = renderRoute(
      "/producto/otra",
      createElement(ProductCard, {
        product,
        siteId: null,
        storeSlug: "luna",
        headingTag: "h3",
        sizes: "(min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw",
      }),
    );
    expect(html).toMatch(CARD_IMAGE_BOX);
    expect(html).not.toContain("aspect-[4/5]");
  });

  it("sin imagen conserva el contenedor 3:4 con el placeholder «Sin imagen»", () => {
    const html = renderRoute(
      "/catalogo",
      createElement(ProductCard, { product: { ...product, image: null }, siteId: null, storeSlug: "luna" }),
    );
    expect(html).toMatch(
      /<div class="relative aspect-\[3\/4\] w-full overflow-hidden rounded-\[var\(--radius-card\)\] bg-surface-container"><span[^>]*>Sin imagen<\/span>/,
    );
  });

  it("no queda aspect-[4/5] en la card y el hero conserva sus proporciones", () => {
    expect(productCardSource).not.toContain("aspect-[4/5]");
    expect(heroCarouselSource.match(/aspect-\[4\/5\] w-full overflow-hidden bg-surface-2 sm:aspect-\[16\/7\]/g)).toHaveLength(2);
  });
});

describe("galería de la ficha en proporción 3:4", () => {
  const images = [
    image,
    { ...image, id: "img2", sortOrder: 1, fullUrl: "https://bucket.tucatalogo.live/full2.webp", thumbUrl: "https://bucket.tucatalogo.live/thumb2.webp" },
  ];

  it("el slide principal usa aspect-[3/4] y conserva controles y aria", () => {
    const html = renderToStaticMarkup(createElement(ProductGallery, { images, productName: "Botas" }));
    expect(html).toMatch(/<div class="group relative aspect-\[3\/4\] overflow-hidden rounded-\[var\(--radius-card\)\]/);
    expect(html).toContain('aria-label="Ampliar imagen 1 de 2: Botas"');
    expect(html).toContain('aria-label="Foto anterior"');
    expect(html).toContain('aria-label="Siguiente foto"');
    expect(html).toContain('role="group" aria-label="Fotos del producto"');
    expect(html).not.toContain("aspect-square");
  });

  it("las miniaturas usan aspect-[3/4] con dimensiones explícitas 3:4", () => {
    const html = renderToStaticMarkup(createElement(ProductGallery, { images, productName: "Botas" }));
    const thumbs = html.match(/<button[^>]*aria-label="Ver foto \d de 2: Botas"[^>]*>/g) ?? [];
    expect(thumbs).toHaveLength(2);
    for (const thumb of thumbs) {
      expect(thumb).toContain("aspect-[3/4]");
      expect(thumb).not.toContain("aspect-square");
    }
    expect(html).toMatch(/<img src="https:\/\/bucket\.tucatalogo\.live\/thumb2\.webp" alt="" width="96" height="128"/);
  });

  it("el estado vacío se alinea a aspect-[3/4]", () => {
    const html = renderToStaticMarkup(createElement(ProductGallery, { images: [], productName: "Botas" }));
    expect(html).toContain("Este producto todavía no tiene fotos.");
    expect(html).toMatch(/<div class="flex aspect-\[3\/4\] w-full items-center justify-center/);
  });

  it("no queda aspect-square en la galería y el lightbox mantiene object-contain", () => {
    expect(productGallerySource).not.toContain("aspect-square");
    expect(productGallerySource).toContain('className="max-h-[75vh] w-auto object-contain"');
  });
});
