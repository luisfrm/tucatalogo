import { createElement, Fragment } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  pathname: "/",
  data: null as Record<string, unknown> | null,
}));

vi.mock("react-router", () => ({
  Link: ({ children, to, ...props }: Record<string, unknown>) =>
    createElement(
      "a",
      { href: typeof to === "string" ? to : "#", ...props },
      children as React.ReactNode,
    ),
  Outlet: () => createElement("div", { "data-outlet": "true" }),
  useLocation: () => ({ pathname: mocks.pathname, search: "" }),
  useNavigation: () => ({ state: "idle", location: null, formMethod: undefined }),
  useRouteLoaderData: () => mocks.data,
  isRouteErrorResponse: () => false,
  Links: () => null,
  Meta: () => null,
  Scripts: () => null,
  ScrollRestoration: () => null,
  redirect: vi.fn(),
}));

vi.mock("@tucatalogo/ui", () => ({
  NavigationProgress: ({ showPending }: { showPending?: boolean }) =>
    createElement("div", { "data-nav-progress": String(showPending) }),
  NavigationPendingProvider: ({ children }: { children: React.ReactNode }) =>
    createElement(Fragment, null, children),
  useNavigationPending: () => ({
    isNavigating: false,
    isRouteChange: false,
    targetPathname: null,
    showPending: false,
  }),
}));

vi.mock("~/components/storefront-shell", () => ({
  StorefrontShell: ({ children }: { children: React.ReactNode }) =>
    createElement("section", { "data-shell": "storefront" }, children),
}));

vi.mock("~/lib/runtime.server", () => ({
  createRequestRuntime: vi.fn(),
  fail: vi.fn(),
  fetchPanelStoreForRoot: vi.fn(),
  fetchPublicStoreOrNull: vi.fn(),
  healthRootData: vi.fn(),
  notFound: vi.fn(),
  resolveStoreRequest: vi.fn(),
}));

import App, { Layout } from "../app/root";

const store = {
  slug: "luna",
  name: "Luna",
  logoUrl: null,
  currency: "USD",
  hasWhatsapp: false,
  address: "Calle 1",
  phone: "555",
  bio: null,
};

function rootData(overrides: Record<string, unknown> = {}) {
  return {
    surface: "storefront",
    store,
    categories: [],
    mode: "light",
    siteId: null,
    ...overrides,
  };
}

beforeEach(() => {
  mocks.pathname = "/";
  mocks.data = rootData();
});

describe("shell del storefront en root (#17)", () => {
  it("no envuelve la home linktree `/` en header/footer/barra del shell", () => {
    const html = renderToStaticMarkup(createElement(App));

    expect(html).toContain('data-outlet="true"');
    expect(html).not.toContain('data-shell="storefront"');
  });

  it("mantiene el shell vitrina en `/catalogo` y `/producto/:slug`", () => {
    for (const pathname of ["/catalogo", "/producto/producto-1"]) {
      mocks.pathname = pathname;
      const html = renderToStaticMarkup(createElement(App));

      expect(html, pathname).toContain('data-shell="storefront"');
      expect(html, pathname).toContain('data-outlet="true"');
    }
  });

  it("no cambia `/panel-admin`: sigue sin shell de tienda ni store obligatorio", () => {
    mocks.pathname = "/panel-admin/productos";
    mocks.data = rootData({ surface: "panel-admin", store: null });

    const html = renderToStaticMarkup(createElement(App));

    expect(html).toContain('data-outlet="true"');
    expect(html).not.toContain('data-shell="storefront"');
  });

  it("el Layout monta la barra compartida y no inyecta wrapper extra en la home (#32)", () => {
    mocks.pathname = "/";
    const html = renderToStaticMarkup(
      createElement(Layout, {
        children: createElement(
          "main",
          { "data-home": "true", className: "h-dvh max-h-dvh overflow-hidden" },
          "Home",
        ),
      }),
    );

    expect(html).toContain('data-nav-progress="false"');
    expect(html).toContain('<main data-home="true" class="h-dvh max-h-dvh overflow-hidden">');
    // La home queda como hijo directo del body, sin wrapper de skeleton/atenuación.
    expect(html).toMatch(/<\/div><main data-home="true"/);
    expect(html).not.toContain("Cargando pantalla");
  });
});

describe("altura mínima del documento en dvh (#28)", () => {
  it("el body del root usa min-h-dvh y no min-h-screen (100vh)", () => {
    // En móvil real con barra de URL visible `100vh > 100dvh = innerHeight`:
    // un body con `100vh` reintroduce scroll en la home de pantalla fija.
    const html = renderToStaticMarkup(createElement(Layout, { children: null }));

    const bodyTag = html.match(/<body[^>]*>/)?.[0] ?? "";
    expect(bodyTag).toContain("min-h-dvh");
    expect(bodyTag).not.toContain("min-h-screen");
    expect(bodyTag).not.toContain("100vh");
  });
});
