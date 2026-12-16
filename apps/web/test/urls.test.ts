import { describe, expect, it } from "vitest";

import {
  catalogHref,
  categoryHref,
  clearCatalogSearchHref,
  homeHref,
  humanizeCategorySlug,
  legacyProductsRedirect,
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

  it("redirige /productos a /catalogo (301) conservando la query", () => {
    const legacy = new URL(
      "http://demo.localhost:5173/productos?category=ojos&q=labial&sort=price-asc&page=2&siteId=demo",
    );
    expect(legacyProductsRedirect(legacy)).toEqual({
      location: "/catalogo?category=ojos&q=labial&sort=price-asc&page=2&siteId=demo",
      status: 301,
    });
  });

  it("codifica el slug del producto", () => {
    expect(productHref("botas-de-cuero")).toBe("/producto/botas-de-cuero");
  });

  it("lee y acota los query params del catálogo incluyendo sort", () => {
    const url = new URL("http://demo.localhost:5173/catalogo?category= zapatos &q=&page=0");
    expect(readCatalogQuery(url)).toEqual({
      category: "zapatos",
      q: null,
      maxPrice: null,
      page: 1,
      sort: "default",
    });

    expect(
      readCatalogQuery(new URL("http://demo.localhost:5173/catalogo?q=camisa&page=99999&sort=price-desc")),
    ).toEqual({ category: null, q: "camisa", maxPrice: null, page: 10000, sort: "price-desc" });

    expect(
      readCatalogQuery(new URL("http://demo.localhost:5173/catalogo?sort=price-asc")).sort,
    ).toBe("price-asc");
    expect(
      readCatalogQuery(new URL("http://demo.localhost:5173/catalogo?sort=inventado")).sort,
    ).toBe("default");
    expect(readCatalogQuery(new URL("http://demo.localhost:5173/catalogo?page=abc")).page).toBe(1);
    expect(readCatalogQuery(new URL("http://demo.localhost:5173/catalogo?page=-3")).page).toBe(1);
  });

  it("lee maxPrice en unidad mínima y descarta valores corruptos", () => {
    expect(
      readCatalogQuery(new URL("http://demo.localhost:5173/catalogo?maxPrice=4200")).maxPrice,
    ).toBe(4200);
    expect(
      readCatalogQuery(new URL("http://demo.localhost:5173/catalogo?maxPrice=0")).maxPrice,
    ).toBe(0);
    expect(
      readCatalogQuery(new URL("http://demo.localhost:5173/catalogo?maxPrice=100000000")).maxPrice,
    ).toBe(100_000_000);

    for (const raw of ["", "abc", "-5", "12.5", "100000001", "1e3"]) {
      expect(
        readCatalogQuery(
          new URL(`http://demo.localhost:5173/catalogo?maxPrice=${encodeURIComponent(raw)}`),
        ).maxPrice,
        `maxPrice=${raw}`,
      ).toBeNull();
    }
  });

  it("catalogHref conserva maxPrice y lo omite si es null o inválido", () => {
    expect(
      catalogHref({
        category: "ojos",
        q: null,
        maxPrice: 4200,
        sort: "price-asc",
        page: 2,
        siteId: "demo",
      }),
    ).toBe("/catalogo?category=ojos&maxPrice=4200&sort=price-asc&page=2&siteId=demo");
    expect(catalogHref({ maxPrice: 0 })).toBe("/catalogo?maxPrice=0");
    expect(catalogHref({ maxPrice: null })).toBe("/catalogo");
    expect(catalogHref({ maxPrice: Number.NaN })).toBe("/catalogo");
    expect(catalogHref({ maxPrice: 100_000_001 })).toBe("/catalogo");
    expect(catalogHref({ maxPrice: 12.5 })).toBe("/catalogo");
  });

  it("pageHref y categoryHref conservan maxPrice", () => {
    expect(pageHref(2, { category: "ojos", maxPrice: 4200, siteId: "demo" })).toBe(
      "/catalogo?category=ojos&maxPrice=4200&page=2&siteId=demo",
    );
    expect(categoryHref("ojos", { maxPrice: 4200, siteId: "demo" })).toBe(
      "/catalogo?category=ojos&maxPrice=4200&siteId=demo",
    );
  });

  it("clearCatalogSearchHref quita q y page y conserva los demas filtros validos", () => {
    expect(
      clearCatalogSearchHref(
        "?q=labial&page=2&category=ojos&maxPrice=4200&sort=price-desc&siteId=demo",
      ),
    ).toBe("/catalogo?category=ojos&maxPrice=4200&sort=price-desc&siteId=demo");
    expect(clearCatalogSearchHref("?q=labial&siteId=demo", { siteId: "demo" })).toBe(
      "/catalogo?siteId=demo",
    );
  });

  it("clearCatalogSearchHref descarta q, page, maxPrice corrupto, sort invalido y categoria vacia", () => {
    expect(clearCatalogSearchHref("?q=labial&page=3")).toBe("/catalogo");
    expect(
      clearCatalogSearchHref("?maxPrice=abc&sort=inventado&category=%20&q=x&page=2"),
    ).toBe("/catalogo");
    expect(clearCatalogSearchHref("")).toBe("/catalogo");
    expect(clearCatalogSearchHref("?q=x&maxPrice=0")).toBe("/catalogo?maxPrice=0");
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
