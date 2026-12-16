import { describe, expect, it } from "vitest";

import { shouldRevalidateRoot } from "../app/lib/catalog-navigation";
import paginationSource from "../app/components/pagination.tsx?raw";

function url(path: string, origin = "https://demo.localhost:5173"): URL {
  return new URL(path, origin);
}

describe("shouldRevalidate del root en /catalogo", () => {
  const base = {
    current: url("/catalogo?category=ojos&maxPrice=4200"),
    next: url("/catalogo?category=ojos&maxPrice=5000&sort=price-asc"),
    formMethod: undefined as string | undefined,
    defaultShouldRevalidate: true,
  };

  it("no revalida el root cuando solo cambia la query del catálogo", () => {
    expect(shouldRevalidateRoot(base)).toBe(false);
    expect(
      shouldRevalidateRoot({
        ...base,
        current: url("/catalogo"),
        next: url("/catalogo?q=labial&page=2"),
      }),
    ).toBe(false);
    expect(
      shouldRevalidateRoot({
        ...base,
        formMethod: "GET",
        next: url("/catalogo?sort=price-desc"),
      }),
    ).toBe(false);
  });

  it("revalida cuando cambia la tienda (host) o el siteId", () => {
    expect(
      shouldRevalidateRoot({
        ...base,
        next: url("/catalogo?maxPrice=5000", "https://otra.localhost:5173"),
      }),
    ).toBe(true);
    expect(
      shouldRevalidateRoot({
        ...base,
        current: url("/catalogo?siteId=demo"),
        next: url("/catalogo?siteId=otra"),
      }),
    ).toBe(true);
    expect(
      shouldRevalidateRoot({
        ...base,
        current: url("/catalogo?siteId=demo"),
        next: url("/catalogo?siteId=demo&q=labial"),
      }),
    ).toBe(false);
  });

  it("revalida cuando la ruta sale de /catalogo o se envía un formulario (modo/sesión)", () => {
    expect(
      shouldRevalidateRoot({
        ...base,
        next: url("/producto/labial"),
      }),
    ).toBe(true);
    expect(
      shouldRevalidateRoot({
        ...base,
        current: url("/"),
        next: url("/catalogo?category=ojos"),
      }),
    ).toBe(true);
    expect(
      shouldRevalidateRoot({
        ...base,
        next: url("/panel-admin"),
      }),
    ).toBe(true);
    // Cambio de modo: POST a /color-mode que redirige a la misma URL del catálogo.
    expect(
      shouldRevalidateRoot({
        ...base,
        formMethod: "POST",
        next: url("/catalogo?category=ojos&maxPrice=4200"),
      }),
    ).toBe(true);
  });

  it("respeta defaultShouldRevalidate=false", () => {
    expect(
      shouldRevalidateRoot({
        ...base,
        defaultShouldRevalidate: false,
      }),
    ).toBe(false);
  });
});

describe("decisión de scroll en la paginación", () => {
  it("cambiar de página no usa preventScrollReset: ScrollRestoration sube al inicio", () => {
    expect(paginationSource).toContain("pageHref(");
    expect(paginationSource).not.toMatch(/<Link\b[^>]*preventScrollReset/);
  });
});
