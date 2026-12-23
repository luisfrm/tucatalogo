import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const runtime = {
  requestId: "req-1",
  api: { id: "api-client" },
  environment: "local",
  appDomain: "tucatalogo.live",
  isProduction: false,
  allowSiteId: true,
  noindex: true,
  secure: false,
};

const mocks = vi.hoisted(() => ({
  readStoreSession: vi.fn(),
  getPanelStore: vi.fn(),
  listPanelProducts: vi.fn(),
  getPanelProduct: vi.fn(),
  updatePanelProduct: vi.fn(),
  createPanelProduct: vi.fn(),
  listPanelCategories: vi.fn(),
  listPanelHero: vi.fn(),
  listPanelStoreLinks: vi.fn(),
  getPanelStats: vi.fn(),
  fetcherData: undefined as Record<string, unknown> | undefined,
  actionData: undefined as Record<string, unknown> | undefined,
}));

vi.mock("react-router", async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>;
  return {
    ...actual,
    Form: ({ children, ...props }: Record<string, unknown>) =>
      createElement("form", props, children as React.ReactNode),
    Link: ({ children, to, ...props }: Record<string, unknown>) =>
      createElement(
        "a",
        { href: typeof to === "string" ? to : "#", ...props },
        children as React.ReactNode,
      ),
    useActionData: () => mocks.actionData,
    useNavigation: () => ({ state: "idle" }),
    useNavigate: () => vi.fn(),
    useSubmit: () => vi.fn(),
    useFetcher: () => ({
      data: mocks.fetcherData,
      state: "idle",
      Form: ({ children, ...props }: Record<string, unknown>) =>
        createElement("form", props, children as React.ReactNode),
    }),
  };
});

vi.mock("@tucatalogo/api-client", async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>;
  return {
    ...actual,
    readStoreSession: mocks.readStoreSession,
    getPanelStore: mocks.getPanelStore,
    listPanelProducts: mocks.listPanelProducts,
    getPanelProduct: mocks.getPanelProduct,
    updatePanelProduct: mocks.updatePanelProduct,
    createPanelProduct: mocks.createPanelProduct,
    listPanelCategories: mocks.listPanelCategories,
    listPanelHero: mocks.listPanelHero,
    listPanelStoreLinks: mocks.listPanelStoreLinks,
    getPanelStats: mocks.getPanelStats,
  };
});

vi.mock("~/lib/runtime.server", () => ({
  createRequestRuntime: () => runtime,
  resolveStoreRequest: () => ({
    slug: "luna",
    siteId: "luna",
    surface: "panel-admin",
    runtime,
  }),
  throwApiFailure: (_rt: unknown, error: unknown, event: string) => {
    throw new Error(`throwApiFailure:${event}:${error instanceof Error ? error.message : String(error)}`);
  },
  fail: (_requestId: string, status: number, message: string, event: string) => {
    throw new Error(`fail:${status}:${event}:${message}`);
  },
}));

import { ApiClientError } from "@tucatalogo/api-client";
import { actionRequest } from "@tucatalogo/shared/testing";
import type { StoreRole } from "@tucatalogo/types";

import PanelDashboard, { loader as dashboardLoader } from "../app/routes/panel-admin/dashboard";
import PanelProducts, { loader as productsLoader } from "../app/routes/panel-admin/products";
import {
  action as productNewAction,
  loader as productNewLoader,
} from "../app/routes/panel-admin/product-new";
import PanelProductEdit, {
  action as productEditAction,
  loader as productEditLoader,
} from "../app/routes/panel-admin/product-edit";
import PanelCategories from "../app/routes/panel-admin/categories";
import PanelHero from "../app/routes/panel-admin/hero";
import PanelLinks from "../app/routes/panel-admin/links";
import PanelSettings, {
  action as settingsAction,
  loader as settingsLoader,
} from "../app/routes/panel-admin/settings";

const panelStore = {
  id: "store-1",
  slug: "luna",
  name: "Luna",
  status: "active" as const,
  suspendedBy: null,
  suspendedReason: null,
  suspendedAt: null,
  themeId: "rose",
  address: null,
  phone: null,
  bio: null,
  colorModeDefault: "light" as const,
  currency: "USD" as const,
  whatsappNumber: null,
  whatsappMessageTemplate: null,
  logoKey: null,
  logoUrl: null,
  faviconKey: null,
  faviconUrl: null,
  appleTouchIconKey: null,
  appleTouchIconUrl: null,
  plan: "free",
  owner: { id: "u-1", email: "owner@example.test", name: "Dueña" },
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

const sampleProduct = {
  id: "prod-1",
  name: "Sandalias",
  slug: "sandalias",
  description: "Cómodas",
  priceMinor: 2500,
  currency: "USD" as const,
  categoryId: null,
  isActive: true,
  sortOrder: 0,
  images: [
    {
      id: "img-1",
      alt: "Sandalias",
      width: 1200,
      height: 1500,
      sortOrder: 0,
      fullUrl: "https://bucket.example/full.webp",
      thumbUrl: "https://bucket.example/thumb.webp",
    },
  ],
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

function setSessionRole(role: StoreRole) {
  mocks.readStoreSession.mockResolvedValue({
    data: {
      user: { id: `u-${role}`, name: role, email: `${role}@example.test` },
      store: { id: "store-1", slug: "luna", name: "Luna", status: "active" },
      role,
      expiresAt: "2026-12-31T00:00:00.000Z",
    },
    setCookies: [],
  });
}

function formRequest(url: string, fields: Record<string, string>): Request {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.set(key, value);
  return actionRequest(url, { method: "POST", body: form });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.fetcherData = undefined;
  mocks.actionData = undefined;
  mocks.getPanelStore.mockResolvedValue(panelStore);
  mocks.listPanelProducts.mockResolvedValue({
    items: [sampleProduct],
    page: 1,
    pageSize: 20,
    total: 1,
    hasMore: false,
  });
  mocks.getPanelProduct.mockResolvedValue(sampleProduct);
  mocks.listPanelCategories.mockResolvedValue({
    items: [{ id: "cat-1", name: "Calzado", slug: "calzado", productCount: 1, sortOrder: 0 }],
  });
  mocks.listPanelHero.mockResolvedValue({
    items: [
      {
        id: "slide-1",
        title: "Verano",
        subtitle: null,
        ctaLabel: null,
        ctaUrl: null,
        desktopUrl: "https://bucket.example/d.webp",
        mobileUrl: "https://bucket.example/m.webp",
        isActive: true,
        sortOrder: 0,
      },
    ],
    limit: 10,
  });
  mocks.listPanelStoreLinks.mockResolvedValue({
    items: [{ id: "link-1", label: "Catálogo", url: "/catalogo", sortOrder: 0 }],
    limit: 10,
  });
  mocks.getPanelStats.mockResolvedValue({
    period: "7d",
    from: "2026-12-17",
    to: "2026-12-23",
    totals: { productViews: 0, addToCart: 0, whatsappOrders: 0 },
    previousTotals: { productViews: 0, addToCart: 0, whatsappOrders: 0 },
    daily: [
      "2026-12-17",
      "2026-12-18",
      "2026-12-19",
      "2026-12-20",
      "2026-12-21",
      "2026-12-22",
      "2026-12-23",
    ].map((date) => ({ date, productViews: 0, addToCart: 0, whatsappOrders: 0 })),
    topProducts: [],
  });
});

describe("dashboard por rol", () => {
  it("reader carga sin llamar getPanelStore y oculta CTAs de escritura", async () => {
    setSessionRole("reader");
    const data = await dashboardLoader({
      request: new Request("https://luna.localhost/panel-admin?siteId=luna"),
      params: {},
      context: {},
    } as never);

    expect(mocks.getPanelStore).not.toHaveBeenCalled();
    expect(data.role).toBe("reader");

    const html = renderToStaticMarkup(
      createElement(PanelDashboard as never, { loaderData: data } as never),
    );
    expect(html).toContain("Hola, Luna");
    expect(html).not.toContain("Nuevo producto");
    expect(html).not.toContain("Ajustes de la tienda");
    expect(html).not.toContain("Editar el hero");
    expect(html).not.toContain("Crear el primer producto");
  });

  it("editor y owner ven CTAs permitidas y Ajustes de tienda; «Editar el hero» sale de «Tu tienda»", async () => {
    setSessionRole("editor");
    const data = await dashboardLoader({
      request: new Request("https://luna.localhost/panel-admin?siteId=luna"),
      params: {},
      context: {},
    } as never);

    expect(mocks.getPanelStore).toHaveBeenCalledTimes(1);
    const html = renderToStaticMarkup(
      createElement(PanelDashboard as never, { loaderData: data } as never),
    );
    expect(html).toContain("Nuevo producto");
    expect(html).toContain("Ajustes de la tienda");
    expect(html).toContain(">Editar hero<");
    expect(html).not.toContain("Editar el hero");
    expect(html).toContain('aria-label="Estadísticas de la tienda"');
  });
});

describe("productos y product-new/edit por rol", () => {
  it("reader ve lista de productos en solo lectura sin crear, editar, toggle, reordenar ni eliminar", async () => {
    setSessionRole("reader");
    const data = await productsLoader({
      request: new Request("https://luna.localhost/panel-admin/productos?siteId=luna"),
      params: {},
      context: {},
    } as never);
    expect(data).not.toHaveProperty("currency");

    const html = renderToStaticMarkup(
      createElement(PanelProducts as never, { loaderData: data } as never),
    );
    expect(html).toContain("Sandalias");
    expect(html).not.toContain("Nuevo producto");
    expect(html).not.toContain(">Editar<");
    expect(html).not.toContain('name="intent" value="reorder"');
    expect(html).not.toContain('name="intent" value="toggle"');
    expect(html).not.toContain("Eliminar producto");
    expect(html).toContain("Ver detalle");
  });

  it("product-new bloquea al reader en loader y action con 403 ROLE_FORBIDDEN (sin 500)", async () => {
    setSessionRole("reader");
    let thrown: unknown;
    try {
      await productNewLoader({
        request: new Request("https://luna.localhost/panel-admin/productos/nuevo?siteId=luna"),
        params: {},
        context: {},
      } as never);
    } catch (error) {
      thrown = error;
    }
    expect((thrown as { init?: { status?: number } }).init?.status).toBe(403);
    expect((thrown as { data?: Record<string, unknown> }).data).toMatchObject({
      code: "FORBIDDEN",
      reason: "ROLE_FORBIDDEN",
    });

    const actionRes = (await productNewAction({
      request: formRequest("https://luna.localhost/panel-admin/productos/nuevo?siteId=luna", {
        name: "Test",
        price: "10",
      }),
      params: {},
      context: {},
    } as never)) as { data?: Record<string, unknown>; init?: { status?: number } };
    expect(actionRes.init?.status).toBe(403);
    expect(actionRes.data).toMatchObject({
      ok: false,
      code: "FORBIDDEN",
      reason: "ROLE_FORBIDDEN",
    });
    expect(mocks.createPanelProduct).not.toHaveBeenCalled();
  });

  it("product-edit permite lectura a reader sin getPanelStore y oculta formularios de mutación", async () => {
    setSessionRole("reader");
    const data = await productEditLoader({
      request: new Request("https://luna.localhost/panel-admin/productos/prod-1?siteId=luna"),
      params: { id: "prod-1" },
      context: {},
    } as never);

    expect(mocks.getPanelStore).not.toHaveBeenCalled();
    expect(data.role).toBe("reader");

    const html = renderToStaticMarkup(
      createElement(PanelProductEdit as never, { loaderData: data } as never),
    );
    expect(html).toContain("Sandalias");
    expect(html).toContain("Solo lectura");
    expect(html).not.toContain("Guardar cambios");
    expect(html).not.toContain("Eliminar producto");
    expect(html).not.toContain("Añadir imagen");
    expect(html).not.toContain('name="intent"');

    const actionRes = (await productEditAction({
      request: formRequest("https://luna.localhost/panel-admin/productos/prod-1?siteId=luna", {
        intent: "update",
        name: "Sandalias 2",
        slug: "sandalias",
        price: "20",
      }),
      params: { id: "prod-1" },
      context: {},
    } as never)) as { data?: Record<string, unknown>; init?: { status?: number } };
    expect(actionRes.init?.status).toBe(403);
    expect(actionRes.data).toMatchObject({
      ok: false,
      code: "FORBIDDEN",
      reason: "ROLE_FORBIDDEN",
    });
    expect(mocks.updatePanelProduct).not.toHaveBeenCalled();
  });
});

describe("categorías, hero y enlaces en modo reader", () => {
  it("categorías oculta alta, edición, reorden y borrado para reader", () => {
    const html = renderToStaticMarkup(
      createElement(PanelCategories as never, {
        loaderData: {
          siteId: "luna",
          role: "reader",
          items: [{ id: "cat-1", name: "Calzado", slug: "calzado", productCount: 1 }],
          flash: null,
        },
      } as never),
    );
    expect(html).toContain("Calzado");
    expect(html).not.toContain("Nueva categoría");
    expect(html).not.toContain("Crear categoría");
    expect(html).not.toContain("Editar nombre o identificador");
    expect(html).not.toContain('name="intent"');
  });

  it("hero oculta alta, edición, reemplazo de imágenes, reorden y borrado para reader", () => {
    const html = renderToStaticMarkup(
      createElement(PanelHero as never, {
        loaderData: {
          siteId: "luna",
          role: "reader",
          items: [
            {
              id: "slide-1",
              title: "Verano",
              subtitle: null,
              ctaLabel: null,
              ctaUrl: null,
              desktopUrl: "https://bucket.example/d.webp",
              mobileUrl: "https://bucket.example/m.webp",
              isActive: true,
              sortOrder: 0,
            },
          ],
          limit: 10,
          flash: null,
        },
      } as never),
    );
    expect(html).toContain("Verano");
    expect(html).not.toContain("Añadir slide");
    expect(html).not.toContain("Editar textos, botón y visibilidad");
    expect(html).not.toContain("Reemplazar imágenes");
    expect(html).not.toContain('name="intent"');
  });

  it("enlaces oculta alta, presets, edición, reorden y borrado para reader", () => {
    const html = renderToStaticMarkup(
      createElement(PanelLinks as never, {
        loaderData: {
          siteId: "luna",
          role: "reader",
          items: [{ id: "link-1", label: "Catálogo", url: "/catalogo", sortOrder: 0 }],
          limit: 10,
          whatsappNumber: null,
          flash: null,
        },
      } as never),
    );
    expect(html).toContain("Catálogo");
    expect(html).not.toContain("Nuevo enlace");
    expect(html).not.toContain("Añadir enlace");
    expect(html).not.toContain("Editar texto o URL");
    expect(html).not.toContain('name="intent"');
  });
});

describe("settings por rol", () => {
  it("reader recibe 403 ROLE_FORBIDDEN en loader y action de settings", async () => {
    setSessionRole("reader");
    let thrown: unknown;
    try {
      await settingsLoader({
        request: new Request("https://luna.localhost/panel-admin/settings?siteId=luna"),
        params: {},
        context: {},
      } as never);
    } catch (error) {
      thrown = error;
    }
    expect((thrown as { init?: { status?: number } }).init?.status).toBe(403);
    expect((thrown as { data?: Record<string, unknown> }).data).toMatchObject({
      code: "FORBIDDEN",
      reason: "ROLE_FORBIDDEN",
    });

    const actionRes = (await settingsAction({
      request: formRequest("https://luna.localhost/panel-admin/settings?siteId=luna", {
        intent: "save-store",
        name: "Luna",
      }),
      params: {},
      context: {},
    } as never)) as { data?: Record<string, unknown>; init?: { status?: number } };
    expect(actionRes.init?.status).toBe(403);
    expect(actionRes.data).toMatchObject({
      ok: false,
      code: "FORBIDDEN",
      reason: "ROLE_FORBIDDEN",
    });
  });

  it("editor ve Datos y Logo en settings pero NO Estado ni Eliminar tienda; owner ve todo", async () => {
    setSessionRole("editor");
    const editorData = await settingsLoader({
      request: new Request("https://luna.localhost/panel-admin/settings?siteId=luna"),
      params: {},
      context: {},
    } as never);
    const editorHtml = renderToStaticMarkup(
      createElement(PanelSettings as never, { loaderData: editorData } as never),
    );
    expect(editorHtml).toContain("Datos y apariencia");
    expect(editorHtml).toContain("Logo");
    expect(editorHtml).not.toContain("Estado de la tienda");
    expect(editorHtml).not.toContain("Suspender la tienda");
    expect(editorHtml).not.toContain("Eliminar la tienda");

    // Editor cannot suspend or delete via action even with raw POST.
    const suspendDenied = (await settingsAction({
      request: formRequest("https://luna.localhost/panel-admin/settings?siteId=luna", {
        intent: "suspend",
        confirm: "suspender",
      }),
      params: {},
      context: {},
    } as never)) as { data?: Record<string, unknown>; init?: { status?: number } };
    expect(suspendDenied.init?.status).toBe(403);
    expect(suspendDenied.data).toMatchObject({ code: "FORBIDDEN", reason: "ROLE_FORBIDDEN" });

    setSessionRole("owner");
    const ownerData = await settingsLoader({
      request: new Request("https://luna.localhost/panel-admin/settings?siteId=luna"),
      params: {},
      context: {},
    } as never);
    const ownerHtml = renderToStaticMarkup(
      createElement(PanelSettings as never, { loaderData: ownerData } as never),
    );
    expect(ownerHtml).toContain("Estado de la tienda");
    expect(ownerHtml).toContain("Eliminar la tienda");
  });

  it("si el API devuelve 403 ROLE_FORBIDDEN en mutación, la UI recibe code/reason sin mensaje crudo", async () => {
    setSessionRole("owner");
    mocks.updatePanelProduct.mockRejectedValueOnce(
      new ApiClientError(403, "FORBIDDEN", "raw api role message", "ROLE_FORBIDDEN"),
    );

    const res = (await productEditAction({
      request: formRequest("https://luna.localhost/panel-admin/productos/prod-1?siteId=luna", {
        intent: "update",
        name: "Sandalias",
        slug: "sandalias",
        price: "20",
      }),
      params: { id: "prod-1" },
      context: {},
    } as never)) as { data?: Record<string, unknown>; init?: { status?: number } };

    expect(res.init?.status).toBe(403);
    expect(res.data).toMatchObject({
      ok: false,
      code: "FORBIDDEN",
      reason: "ROLE_FORBIDDEN",
    });
    expect(JSON.stringify(res.data)).not.toContain("raw api role message");
  });

  it("miembro expulsado (403 STORE_MISMATCH en loader de recurso) redirige a login", async () => {
    setSessionRole("editor");
    mocks.listPanelProducts.mockRejectedValueOnce(
      new ApiClientError(403, "FORBIDDEN", "expelled", "STORE_MISMATCH"),
    );

    let thrown: unknown;
    try {
      await productsLoader({
        request: new Request("https://luna.localhost/panel-admin/productos?siteId=luna"),
        params: {},
        context: {},
      } as never);
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(Response);
    expect((thrown as Response).headers.get("location")).toContain("/panel-admin/login");
  });
});
