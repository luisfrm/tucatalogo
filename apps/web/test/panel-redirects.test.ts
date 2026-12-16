import { describe, expect, it } from "vitest";

import { isPanelAdminPath } from "../app/lib/host";
import { safePanelRedirect, withFlash } from "../app/lib/panel";
import { legacyProductsRedirect, sanitizeRedirectTarget } from "../app/lib/urls";

describe("withFlash seguro frente a .data y _routes", () => {
  it("quita .data y _routes y conserva filtros, query y hash", () => {
    const url = new URL(
      "https://qa.localhost/panel-admin/productos.data?q=zapatos&_routes=panel-admin%2Fproductos&page=2#filtros",
    );
    expect(withFlash(url, "product-status")).toBe(
      "/panel-admin/productos?q=zapatos&page=2&ok=product-status#filtros",
    );
  });

  it("acepta una Request de datos directamente", () => {
    const request = new Request(
      "https://qa.localhost/panel-admin/productos.data?_routes=panel-admin%2Fproductos&status=active",
    );
    expect(withFlash(request, "product-deleted")).toBe(
      "/panel-admin/productos?status=active&ok=product-deleted",
    );
  });

  it("no duplica ni pisa otros parámetros y devuelve una ruta canónica", () => {
    const url = new URL("https://qa.localhost/panel-admin/productos?ok=viejo&page=3");
    expect(withFlash(url, "product-reordered")).toBe(
      "/panel-admin/productos?ok=product-reordered&page=3",
    );
    expect(withFlash(url, "product-reordered")).not.toContain(".data");
    expect(withFlash(url, "product-reordered")).not.toContain("_routes");
  });
});

describe("safePanelRedirect endurecido", () => {
  it("acepta solo rutas internas de /panel-admin y las normaliza", () => {
    expect(safePanelRedirect("/panel-admin")).toBe("/panel-admin");
    expect(safePanelRedirect("/panel-admin/productos?page=2&siteId=demo")).toBe(
      "/panel-admin/productos?page=2&siteId=demo",
    );
    expect(
      safePanelRedirect("/panel-admin/productos.data?q=zapatos&_routes=x&siteId=demo"),
    ).toBe("/panel-admin/productos?q=zapatos&siteId=demo");
    expect(safePanelRedirect("/panel-admin.data?_routes=x")).toBe("/panel-admin");
    expect(safePanelRedirect("/panel-admin/productos#lista")).toBe("/panel-admin/productos#lista");
  });

  it("rechaza esquemas externos, // y rutas fuera de /panel-admin", () => {
    expect(safePanelRedirect("https://evil.example")).toBe("/panel-admin");
    expect(safePanelRedirect("https://evil.example/panel-admin")).toBe("/panel-admin");
    expect(safePanelRedirect("//evil.example")).toBe("/panel-admin");
    expect(safePanelRedirect("//evil.example/panel-admin")).toBe("/panel-admin");
    expect(safePanelRedirect("/panel-adminevil")).toBe("/panel-admin");
    expect(safePanelRedirect("/panel-adminx/productos")).toBe("/panel-admin");
    expect(safePanelRedirect("/panel-admin/../api")).toBe("/panel-admin");
    expect(safePanelRedirect("/\\evil.example")).toBe("/panel-admin");
    expect(safePanelRedirect("javascript:alert(1)")).toBe("/panel-admin");
    expect(safePanelRedirect("/panel-admin\r\nSet-Cookie: a=b")).toBe("/panel-admin");
    expect(safePanelRedirect(null)).toBe("/panel-admin");
  });

  it("usa el fallback indicado sin perder siteId", () => {
    const fallback = "/panel-admin/login?siteId=demo";
    expect(safePanelRedirect("https://evil.example", fallback)).toBe(fallback);
    expect(safePanelRedirect("//evil.example", fallback)).toBe(fallback);
  });
});

describe("sanitizeRedirectTarget endurecido", () => {
  it("normaliza .data y _routes en rutas internas del storefront", () => {
    expect(sanitizeRedirectTarget("/producto/x.data?_routes=a&y=1")).toBe("/producto/x?y=1");
    expect(sanitizeRedirectTarget("/catalogo?q=zapatos&_routes=x&siteId=demo")).toBe(
      "/catalogo?q=zapatos&siteId=demo",
    );
  });

  it("rechaza //, esquemas externos, traversal y saltos de línea", () => {
    expect(sanitizeRedirectTarget("//evil.example")).toBe("/");
    expect(sanitizeRedirectTarget("https://evil.example")).toBe("/");
    expect(sanitizeRedirectTarget("/\\evil.example")).toBe("/");
    expect(sanitizeRedirectTarget("/a/../b")).toBe("/");
    expect(sanitizeRedirectTarget("javascript:alert(1)")).toBe("/");
    expect(sanitizeRedirectTarget("/ok\r\nSet-Cookie: a=b")).toBe("/");
    expect(sanitizeRedirectTarget(null)).toBe("/");
  });
});

describe("legacyProductsRedirect normaliza la URL", () => {
  it("quita .data y _routes del 301 a /catalogo", () => {
    expect(
      legacyProductsRedirect(
        new Request(
          "https://demo.localhost/productos.data?_routes=productos&category=ojos&page=2&siteId=demo",
        ),
      ),
    ).toEqual({ location: "/catalogo?category=ojos&page=2&siteId=demo", status: 301 });
  });
});

describe("isPanelAdminPath normaliza .data", () => {
  it("reconoce el panel también en data requests", () => {
    expect(isPanelAdminPath("/panel-admin")).toBe(true);
    expect(isPanelAdminPath("/panel-admin/productos")).toBe(true);
    expect(isPanelAdminPath("/panel-admin/productos.data")).toBe(true);
    expect(isPanelAdminPath("/panel-admin.data")).toBe(true);
  });

  it("no confunde prefijos parecidos ni el storefront", () => {
    expect(isPanelAdminPath("/panel-adminevil")).toBe(false);
    expect(isPanelAdminPath("/panel-adminx/productos")).toBe(false);
    expect(isPanelAdminPath("/catalogo.data")).toBe(false);
  });
});
