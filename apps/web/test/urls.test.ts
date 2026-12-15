import { describe, expect, it } from "vitest";

import {
  catalogHref,
  categoryHref,
  homeHref,
  humanizeCategorySlug,
  legacyProductsRedirect,
  catalogRedirect,
  pageHref,
  productHref,
  readCatalogQuery,
  sanitizeRedirectTarget,
  storeHref,
  totalPages,
} from "../app/lib/urls";

describe("URLs del storefront", () => {
  it("conserva ?siteId en los enlaces internos", () => {
    expect(storeHref("/producto/zapatos", { siteId: "demo" })).toBe(
      "/producto/zapatos?siteId=demo",
    );
    expect(storeHref("/", { siteId: null })).toBe("/");
  });

  it("construye el catálogo en /catalogo con filtros, orden y página", () => {
    expect(
      catalogHref({ category: "zapatos", q: "rojo", sort: "price-asc", siteId: "demo" }),
    ).toBe("/catalogo?category=zapatos&q=rojo&sort=price-asc&siteId=demo");
    expect(catalogHref({ q: "  ", page: 1 })).toBe("/catalogo");
    expect(pageHref(3, { category: "zapatos", q: null, sort: "price-desc", siteId: "demo" })).toBe(
      "/catalogo?category=zapatos&sort=price-desc&page=3&siteId=demo",
    );
    expect(categoryHref("ojos", { siteId: "demo" })).toBe("/catalogo?category=ojos&siteId=demo");
    expect(homeHref()).toBe("/");
    expect(homeHref({ siteId: "demo" })).toBe("/?siteId=demo");
  });

  it("nunca genera /productos en enlaces internos", () => {
    expect(catalogHref({ category: "ojos", q: "labial", sort: "price-asc", page: 2 })).not.toContain(
      "/productos",
    );
    expect(categoryHref("ojos")).toContain("/catalogo");
    expect(pageHref(2, { category: null, q: null })).toContain("/catalogo");
  });

  it("redirige /productos a /catalogo (301) y / a /catalogo (302) conservando la query", () => {
    const legacy = new URL(
      "http://demo.localhost:5173/productos?category=ojos&q=labial&sort=price-asc&page=2&siteId=demo",
    );
    expect(legacyProductsRedirect(legacy)).toEqual({
      location: "/catalogo?category=ojos&q=labial&sort=price-asc&page=2&siteId=demo",
      status: 301,
    });

    const home = new URL("http://demo.localhost:5173/?category=ojos");
    expect(catalogRedirect(home)).toEqual({
      location: "/catalogo?category=ojos",
      status: 302,
    });
    expect(catalogRedirect(new URL("http://demo.localhost:5173/"))).toEqual({
      location: "/catalogo",
      status: 302,
    });
  });

  it("codifica el slug del producto", () => {
    expect(productHref("botas-de-cuero")).toBe("/producto/botas-de-cuero");
  });

  it("lee y acota los query params del catálogo incluyendo sort", () => {
    const url = new URL("http://demo.localhost:5173/catalogo?category= zapatos &q=&page=0");
    expect(readCatalogQuery(url)).toEqual({ category: "zapatos", q: null, page: 1, sort: "default" });

    expect(
      readCatalogQuery(new URL("http://demo.localhost:5173/catalogo?q=camisa&page=99999&sort=price-desc")),
    ).toEqual({ category: null, q: "camisa", page: 10000, sort: "price-desc" });

    expect(
      readCatalogQuery(new URL("http://demo.localhost:5173/catalogo?sort=price-asc")).sort,
    ).toBe("price-asc");
    expect(
      readCatalogQuery(new URL("http://demo.localhost:5173/catalogo?sort=inventado")).sort,
    ).toBe("default");
    expect(readCatalogQuery(new URL("http://demo.localhost:5173/catalogo?page=abc")).page).toBe(1);
    expect(readCatalogQuery(new URL("http://demo.localhost:5173/catalogo?page=-3")).page).toBe(1);
  });

  it("calcula el total de páginas", () => {
    expect(totalPages(0, 24)).toBe(1);
    expect(totalPages(24, 24)).toBe(1);
    expect(totalPages(25, 24)).toBe(2);
  });

  it("solo acepta redirects relativos del mismo origen", () => {
    expect(sanitizeRedirectTarget("/producto/x?y=1")).toBe("/producto/x?y=1");
    expect(sanitizeRedirectTarget("//evil.com")).toBe("/");
    expect(sanitizeRedirectTarget("https://evil.com")).toBe("/");
    expect(sanitizeRedirectTarget("/ok\r\nSet-Cookie: a=b")).toBe("/");
    expect(sanitizeRedirectTarget(null)).toBe("/");
  });

  it("deriva una etiqueta legible del slug de categoría", () => {
    expect(humanizeCategorySlug("cuidado-facial")).toBe("Cuidado facial");
    expect(humanizeCategorySlug("zapatos")).toBe("Zapatos");
  });
});
