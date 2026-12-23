import { createElement, Fragment } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  pathname: "/",
  data: null as Record<string, unknown> | null,
  fetchPublicStoreOrNull: vi.fn(),
  fetchPanelStoreForRoot: vi.fn(),
  resolveStoreRequest: vi.fn(),
  createRequestRuntime: vi.fn(),
}));

vi.mock("react-router", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return {
    ...actual,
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
  };
});

vi.mock("@tucatalogo/ui", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return {
    ...actual,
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
  };
});

vi.mock("@tucatalogo/api-client", async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>;
  return {
    ...actual,
    listPublicCategories: vi.fn(async () => ({ items: [] })),
  };
});

vi.mock("~/components/storefront-shell", () => ({
  StorefrontShell: ({ children }: { children: React.ReactNode }) =>
    createElement("section", { "data-shell": "storefront" }, children),
}));

// El Toaster real no pinta nada en SSR; el marcador permite comprobar dónde se monta.
vi.mock("~/components/storefront-toaster", () => ({
  StorefrontToaster: () => createElement("div", { "data-storefront-toaster": "true" }),
}));

vi.mock("~/lib/runtime.server", () => ({
  createRequestRuntime: mocks.createRequestRuntime,
  fail: vi.fn(),
  fetchPanelStoreForRoot: mocks.fetchPanelStoreForRoot,
  fetchPublicStoreOrNull: mocks.fetchPublicStoreOrNull,
  healthRootData: vi.fn(),
  notFound: () => new Response("Not Found", { status: 404 }),
  resolveStoreRequest: mocks.resolveStoreRequest,
}));

import App, { Layout, loader as rootLoader } from "../app/root";
import { loader as faviconIcoLoader } from "../app/routes/favicon";

const store = {
  slug: "luna",
  name: "Luna",
  logoUrl: null,
  faviconUrl: null,
  appleTouchIconUrl: null,
  currency: "USD",
  hasWhatsapp: false,
  whatsappNumber: null,
  address: "Calle 1",
  phone: "555",
  bio: null,
};

function rootData(overrides: Record<string, unknown> = {}) {
  return {
    surface: "storefront",
    store,
    favicon: { iconUrl: null, appleTouchIconUrl: null },
    categories: [],
    mode: "light",
    siteId: null,
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.pathname = "/";
  mocks.data = rootData();
  const runtime = {
    requestId: "req-1",
    environment: "local",
    appDomain: "tucatalogo.live",
    isProduction: false,
    allowSiteId: true,
    noindex: true,
    secure: false,
    api: {},
  };
  mocks.createRequestRuntime.mockReturnValue(runtime);
  mocks.resolveStoreRequest.mockImplementation((request: Request) => {
    const url = new URL(request.url);
    const siteId = url.searchParams.get("siteId");
    return {
      slug: siteId ?? url.hostname.split(".")[0] ?? "luna",
      siteId,
      surface: url.pathname.startsWith("/panel-admin") ? "panel-admin" : "storefront",
      runtime,
    };
  });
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

describe("FAB del carrito montado en root (#94)", () => {
  it("pinta el FAB del carrito en /, /catalogo y /producto/:slug", () => {
    for (const pathname of ["/", "/catalogo", "/producto/producto-1"]) {
      mocks.pathname = pathname;
      const html = renderToStaticMarkup(createElement(App));

      expect(html, pathname).toContain('aria-label="Ver carrito"');
      expect(html, pathname).toContain('aria-haspopup="dialog"');
      expect(html, pathname).toContain("z-40");
      expect(html, pathname).toContain("tabler-icon-shopping-bag");
      expect(html, pathname).not.toContain("artículo");
      expect(html, pathname).not.toContain("bg-[var(--color-danger)]");
    }
  });

  it("no pinta el FAB en /panel-admin ni cuando no hay tienda (branch storefront sin store)", () => {
    mocks.pathname = "/panel-admin/productos";
    mocks.data = rootData({ surface: "panel-admin", store: null });
    let html = renderToStaticMarkup(createElement(App));
    expect(html).not.toContain('aria-label="Ver carrito"');
    expect(html).not.toContain("tabler-icon-shopping-bag");

    mocks.pathname = "/panel-admin/productos";
    mocks.data = rootData({ surface: "panel-admin", store: { ...store } });
    html = renderToStaticMarkup(createElement(App));
    expect(html).not.toContain('aria-label="Ver carrito"');

    mocks.pathname = "/catalogo";
    mocks.data = rootData({ surface: "storefront", store: null });
    html = renderToStaticMarkup(createElement(App));
    expect(html).not.toContain('aria-label="Ver carrito"');
  });
});

describe("Toaster del storefront montado en root (#151)", () => {
  it("se monta en /, /catalogo y /producto/:slug junto al carrito", () => {
    for (const pathname of ["/", "/catalogo", "/producto/producto-1"]) {
      mocks.pathname = pathname;
      const html = renderToStaticMarkup(createElement(App));
      expect(html.match(/data-storefront-toaster="true"/g), pathname).toHaveLength(1);
      expect(html, pathname).toContain('aria-label="Ver carrito"');
    }
  });

  it("no se monta en /panel-admin ni sin tienda", () => {
    mocks.pathname = "/panel-admin/productos";
    mocks.data = rootData({ surface: "panel-admin", store: { ...store } });
    expect(renderToStaticMarkup(createElement(App))).not.toContain("data-storefront-toaster");

    mocks.data = rootData({ surface: "panel-admin", store: null });
    expect(renderToStaticMarkup(createElement(App))).not.toContain("data-storefront-toaster");

    mocks.pathname = "/catalogo";
    mocks.data = rootData({ surface: "storefront", store: null });
    expect(renderToStaticMarkup(createElement(App))).not.toContain("data-storefront-toaster");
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

describe("favicon dinámico de tienda en root", () => {
  it("emite el favicon y apple-touch-icon de la tienda en storefront y /panel-admin", () => {
    const iconUrl = "https://bucket.tucatalogo.live/stores/s1/logo/fav-32.png";
    const touchUrl = "https://bucket.tucatalogo.live/stores/s1/logo/touch-180.png";

    for (const surface of ["storefront", "panel-admin"] as const) {
      mocks.data = rootData({
        surface,
        favicon: { iconUrl, appleTouchIconUrl: touchUrl },
      });
      const html = renderToStaticMarkup(createElement(Layout, { children: null }));
      expect(html, surface).toContain(`href="${iconUrl}"`);
      expect(html, surface).toContain('type="image/png"');
      expect(html, surface).toContain('sizes="32x32"');
      expect(html, surface).toContain(`href="${touchUrl}"`);
      expect(html, surface).toContain('rel="apple-touch-icon"');
      expect(html, surface).toContain('sizes="180x180"');
      expect(html, surface).not.toContain('href="/favicon.svg"');
    }
  });

  it("sin logo o tras borrarlo cae a /favicon.svg (TC) sin 500 y /favicon.ico sigue 308", () => {
    mocks.data = rootData({
      surface: "storefront",
      favicon: { iconUrl: null, appleTouchIconUrl: null },
    });
    const html = renderToStaticMarkup(createElement(Layout, { children: null }));
    expect(html).toContain('rel="icon"');
    expect(html).toContain('href="/favicon.svg"');
    expect(html).toContain('type="image/svg+xml"');
    expect(html).not.toContain('rel="apple-touch-icon"');

    const ico = faviconIcoLoader();
    expect(ico.status).toBe(308);
    expect(ico.headers.get("location")).toBe("/favicon.svg");
  });

  it("el loader resuelve favicon desde la tienda del servidor (?siteId dev/local, suspendida y aislamiento entre tiendas)", async () => {
    const storeA = {
      slug: "tienda-a",
      name: "Tienda A",
      themeId: "rose",
      address: null,
      phone: null,
      bio: null,
      colorModeDefault: "light",
      currency: "USD",
      whatsappNumber: null,
      whatsappMessageTemplate: null,
      logoUrl: "http://127.0.0.1:9797/media/stores/a/logo/logo.webp",
      faviconUrl: "http://127.0.0.1:9797/media/stores/a/logo/fav-32.png",
      appleTouchIconUrl: "http://127.0.0.1:9797/media/stores/a/logo/touch-180.png",
      updatedAt: "2026-01-01T00:00:00.000Z",
    };
    const storeB = {
      ...storeA,
      slug: "tienda-b",
      name: "Tienda B",
      logoUrl: null,
      faviconUrl: null,
      appleTouchIconUrl: null,
    };

    mocks.fetchPublicStoreOrNull.mockImplementation(async (_rt: unknown, slug: string) =>
      slug === "tienda-a" ? storeA : storeB,
    );

    const dataA = await rootLoader({
      request: new Request("http://localhost:5173/?siteId=tienda-a"),
      params: {},
      context: {},
    } as never);
    expect(dataA.favicon).toEqual({
      iconUrl: storeA.faviconUrl,
      appleTouchIconUrl: storeA.appleTouchIconUrl,
    });

    const dataB = await rootLoader({
      request: new Request("http://localhost:5173/?siteId=tienda-b"),
      params: {},
      context: {},
    } as never);
    expect(dataB.favicon).toEqual({ iconUrl: null, appleTouchIconUrl: null });

    // Suspended store in /panel-admin still resolves favicon via authenticated panelStore.
    mocks.fetchPublicStoreOrNull.mockResolvedValueOnce(null);
    mocks.fetchPanelStoreForRoot.mockResolvedValueOnce({
      ...storeA,
      id: "a",
      status: "suspended",
      suspendedBy: "owner",
      suspendedReason: null,
      suspendedAt: null,
      logoKey: "k",
      faviconKey: "f",
      appleTouchIconKey: "t",
      plan: "free",
      owner: { id: "o1", email: "o@test.com", name: "Owner" },
      createdAt: "2026-01-01T00:00:00.000Z",
    });

    const panelSuspended = await rootLoader({
      request: new Request("http://localhost:5173/panel-admin?siteId=tienda-a"),
      params: {},
      context: {},
    } as never);
    expect(panelSuspended.favicon).toEqual({
      iconUrl: storeA.faviconUrl,
      appleTouchIconUrl: storeA.appleTouchIconUrl,
    });

    // Unauthenticated /panel-admin on suspended store falls back cleanly to null without 500.
    mocks.fetchPublicStoreOrNull.mockResolvedValueOnce(null);
    mocks.fetchPanelStoreForRoot.mockResolvedValueOnce(null);
    const panelAnon = await rootLoader({
      request: new Request("http://localhost:5173/panel-admin/login?siteId=tienda-a"),
      params: {},
      context: {},
    } as never);
    expect(panelAnon.favicon).toEqual({ iconUrl: null, appleTouchIconUrl: null });
  });
});

describe("whatsappNumber en root (#96)", () => {
  it("el loader expone store.whatsappNumber y mantiene hasWhatsapp sin exponer la plantilla", async () => {
    const basePublicStore = {
      slug: "tienda-a",
      name: "Tienda A",
      themeId: "rose",
      address: null,
      phone: null,
      bio: null,
      colorModeDefault: "light",
      currency: "USD",
      whatsappNumber: "584121234567",
      whatsappMessageTemplate: "Hola {tienda}",
      logoUrl: null,
      faviconUrl: null,
      appleTouchIconUrl: null,
      updatedAt: "2026-01-01T00:00:00.000Z",
    };

    mocks.fetchPublicStoreOrNull.mockResolvedValueOnce(basePublicStore);
    const withWhatsapp = await rootLoader({
      request: new Request("http://localhost:5173/?siteId=tienda-a"),
      params: {},
      context: {},
    } as never);

    expect(withWhatsapp.store).toMatchObject({
      whatsappNumber: "584121234567",
      hasWhatsapp: true,
    });
    expect(withWhatsapp.store).not.toHaveProperty("whatsappMessageTemplate");

    mocks.fetchPublicStoreOrNull.mockResolvedValueOnce({
      ...basePublicStore,
      whatsappNumber: null,
      whatsappMessageTemplate: null,
    });
    const withoutWhatsapp = await rootLoader({
      request: new Request("http://localhost:5173/?siteId=tienda-a"),
      params: {},
      context: {},
    } as never);

    expect(withoutWhatsapp.store).toMatchObject({
      whatsappNumber: null,
      hasWhatsapp: false,
    });
    expect(withoutWhatsapp.store).not.toHaveProperty("whatsappMessageTemplate");
  });

  it("el HTML SSR de Layout y App en / y /catalogo no cambia al exponer whatsappNumber", () => {
    for (const pathname of ["/", "/catalogo"]) {
      mocks.pathname = pathname;

      mocks.data = rootData({
        store: { ...store, hasWhatsapp: false, whatsappNumber: null },
      });
      const withoutNumberHtml = renderToStaticMarkup(
        createElement(Layout, { children: createElement(App) }),
      );

      mocks.data = rootData({
        store: { ...store, hasWhatsapp: true, whatsappNumber: "584121234567" },
      });
      const withNumberHtml = renderToStaticMarkup(
        createElement(Layout, { children: createElement(App) }),
      );

      expect(withNumberHtml, pathname).toBe(withoutNumberHtml);
      expect(withNumberHtml, pathname).not.toContain("584121234567");
    }
  });
});
