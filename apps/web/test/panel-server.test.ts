import { describe, expect, it, vi } from "vitest";

vi.mock("~/lib/runtime.server", () => ({
  createRequestRuntime: vi.fn(),
  resolveStoreRequest: vi.fn(),
  throwApiFailure: vi.fn(),
  fail: vi.fn(),
}));

import {
  loginRedirect,
  panelLoginTarget,
  redirectTo,
  redirectWithCookies,
} from "../app/lib/panel.server";

function thrownRedirect(fn: () => unknown): Response {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(Response);
    return error as Response;
  }
  throw new Error("Se esperaba un redirect");
}

describe("loginRedirect", () => {
  it("no arrastra .data ni _routes en el redirectTo", () => {
    const request = new Request(
      "https://luna.localhost/panel-admin/productos.data?q=zapatos&page=2&siteId=luna&_routes=panel-admin%2Fproductos",
    );
    const response = thrownRedirect(() => loginRedirect(request, "luna"));
    const location = response.headers.get("location") ?? "";

    expect(location).not.toContain(".data");
    expect(location).not.toContain("_routes");

    const parsed = new URL(location, "https://luna.localhost");
    expect(parsed.pathname).toBe("/panel-admin/login");
    expect(parsed.searchParams.get("redirectTo")).toBe(
      "/panel-admin/productos?q=zapatos&page=2&siteId=luna",
    );
    expect(parsed.searchParams.get("siteId")).toBe("luna");
  });
});

describe("helpers de redirect del panel", () => {
  it("panelLoginTarget rechaza destinos externos y normaliza data requests", () => {
    expect(panelLoginTarget("https://evil.example", "luna")).toBe("/panel-admin?siteId=luna");
    expect(panelLoginTarget("//evil.example", "luna")).toBe("/panel-admin?siteId=luna");
    expect(panelLoginTarget("/panel-admin/productos.data?_routes=x&siteId=luna", "luna")).toBe(
      "/panel-admin/productos?siteId=luna",
    );
  });

  it("redirectTo responde 303 con Location canónico", () => {
    const response = redirectTo("/panel-admin/productos?ok=product-status");
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("/panel-admin/productos?ok=product-status");
  });

  it("redirectWithCookies conserva las cookies del API", () => {
    const response = redirectWithCookies("/panel-admin/login", ["sid=; Max-Age=0; Path=/"]);
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("/panel-admin/login");
    expect(response.headers.get("set-cookie")).toContain("sid=");
  });
});
