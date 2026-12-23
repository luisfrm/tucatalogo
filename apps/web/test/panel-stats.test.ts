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
  listPanelCategories: vi.fn(),
  listPanelHero: vi.fn(),
  getPanelStats: vi.fn(),
  throwApiFailure: vi.fn(),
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
    useActionData: () => undefined,
    useNavigation: () => ({ state: "idle" }),
    useNavigate: () => vi.fn(),
    useSubmit: () => vi.fn(),
    useFetcher: () => ({
      data: undefined,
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
    listPanelCategories: mocks.listPanelCategories,
    listPanelHero: mocks.listPanelHero,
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
  throwApiFailure: mocks.throwApiFailure,
  fail: vi.fn(),
}));

import { ApiClientError } from "@tucatalogo/api-client";
import type { PanelStats, StoreRole } from "@tucatalogo/types";

import { StatsDailyChart } from "../app/components/panel/stats-daily-chart";
import { PanelStatsBlock } from "../app/components/panel/stats-block";
import { StatsPeriodSelector } from "../app/components/panel/stats-period-selector";
import {
  isStatsEmpty,
  rankTopProducts,
  readStatsPeriod,
  statsConversionLabel,
  statsDailyChartLabel,
  statsPeriodHref,
  statsVariation,
} from "../app/lib/panel-stats";
import PanelDashboard, { loader as dashboardLoader } from "../app/routes/panel-admin/dashboard";
import statsBlockSource from "../app/components/panel/stats-block.tsx?raw";
import dailyChartSource from "../app/components/panel/stats-daily-chart.tsx?raw";
import periodSelectorSource from "../app/components/panel/stats-period-selector.tsx?raw";
import dashboardSource from "../app/routes/panel-admin/dashboard.tsx?raw";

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
  images: [],
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

const stats7d: PanelStats = {
  period: "7d",
  from: "2026-12-17",
  to: "2026-12-23",
  totals: { productViews: 120, addToCart: 12, whatsappOrders: 3 },
  previousTotals: { productViews: 100, addToCart: 10, whatsappOrders: 0 },
  daily: [
    { date: "2026-12-17", productViews: 10, addToCart: 1, whatsappOrders: 0 },
    { date: "2026-12-18", productViews: 30, addToCart: 3, whatsappOrders: 1 },
    { date: "2026-12-19", productViews: 20, addToCart: 2, whatsappOrders: 1 },
    { date: "2026-12-20", productViews: 15, addToCart: 2, whatsappOrders: 0 },
    { date: "2026-12-21", productViews: 15, addToCart: 1, whatsappOrders: 0 },
    { date: "2026-12-22", productViews: 15, addToCart: 2, whatsappOrders: 1 },
    { date: "2026-12-23", productViews: 15, addToCart: 1, whatsappOrders: 0 },
  ],
  topProducts: [
    {
      productId: "p-low",
      name: "Zapatilla baja",
      slug: "zapatilla-baja",
      thumbUrl: null,
      productViews: 10,
      addToCart: 1,
      whatsappOrders: 0,
    },
    {
      productId: "p-top",
      name: "Sandalia top",
      slug: "sandalia-top",
      thumbUrl: "https://bucket.example/thumb.webp",
      productViews: 50,
      addToCart: 5,
      whatsappOrders: 2,
    },
    {
      productId: "p-mid",
      name: "Bota media",
      slug: "bota-media",
      thumbUrl: null,
      productViews: 30,
      addToCart: 3,
      whatsappOrders: 1,
    },
    {
      productId: "p-second",
      name: "Zapato segundo",
      slug: "zapato-segundo",
      thumbUrl: null,
      productViews: 40,
      addToCart: 4,
      whatsappOrders: 0,
    },
    {
      productId: "p-fourth",
      name: "Tacón cuarto",
      slug: "tacon-cuarto",
      thumbUrl: null,
      productViews: 20,
      addToCart: 2,
      whatsappOrders: 0,
    },
    {
      productId: "p-sixth",
      name: "Zueco sexto",
      slug: "zueco-sexto",
      thumbUrl: null,
      productViews: 5,
      addToCart: 0,
      whatsappOrders: 0,
    },
  ],
};

function buildThirtyDayStats(): PanelStats {
  const start = Date.parse("2026-11-24T00:00:00Z");
  const daily = Array.from({ length: 30 }, (_, index) => ({
    date: new Date(start + index * 86_400_000).toISOString().slice(0, 10),
    productViews: 1,
    addToCart: 0,
    whatsappOrders: 0,
  }));
  return {
    period: "30d",
    from: "2026-11-24",
    to: "2026-12-23",
    totals: { productViews: 30, addToCart: 0, whatsappOrders: 0 },
    previousTotals: { productViews: 0, addToCart: 0, whatsappOrders: 0 },
    daily,
    topProducts: [],
  };
}

const emptyStats: PanelStats = {
  period: "7d",
  from: "2026-12-17",
  to: "2026-12-23",
  totals: { productViews: 0, addToCart: 0, whatsappOrders: 0 },
  previousTotals: { productViews: 0, addToCart: 0, whatsappOrders: 0 },
  daily: stats7d.daily.map((day) => ({
    date: day.date,
    productViews: 0,
    addToCart: 0,
    whatsappOrders: 0,
  })),
  topProducts: [],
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

function renderBlock(stats: PanelStats, siteId: string | null = null): string {
  return renderToStaticMarkup(createElement(PanelStatsBlock, { stats, siteId }));
}

function renderDashboard(data: Awaited<ReturnType<typeof dashboardLoader>>): string {
  return renderToStaticMarkup(createElement(PanelDashboard as never, { loaderData: data } as never));
}

async function runDashboardLoader(url = "https://luna.localhost/panel-admin?siteId=luna") {
  return dashboardLoader({
    request: new Request(url),
    params: {},
    context: {},
  } as never);
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.throwApiFailure.mockImplementation((_rt: unknown, _error: unknown, event: string) => {
    throw new Error(`throwApiFailure:${event}`);
  });
  mocks.getPanelStore.mockResolvedValue(panelStore);
  mocks.listPanelProducts.mockResolvedValue({
    items: [sampleProduct],
    page: 1,
    pageSize: 20,
    total: 1,
    hasMore: false,
  });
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
  mocks.getPanelStats.mockResolvedValue(stats7d);
});

describe("loader del dashboard con estadísticas (issue 155)", () => {
  it("llama getPanelStats con el contexto del panel y el permiso dashboard:read existente", async () => {
    setSessionRole("owner");
    mocks.getPanelStats.mockResolvedValueOnce(buildThirtyDayStats());
    const data = await runDashboardLoader(
      "https://luna.localhost/panel-admin?siteId=luna&period=30d",
    );
    expect(data.stats.period).toBe("30d");

    setSessionRole("editor");
    await runDashboardLoader("https://luna.localhost/panel-admin?siteId=luna&period=30d");

    expect(mocks.getPanelStats).toHaveBeenCalledWith(
      runtime.api,
      { storeSlug: "luna", cookie: undefined, clientIp: undefined },
      "30d",
    );
    expect(dashboardSource).toContain('requirePanelPermission(context, "dashboard", "read")');
  });

  it("sin ?period usa 7d; ?period=30d pide 30d; un periodo inválido se descarta a 7d sin 500", async () => {
    setSessionRole("owner");

    await runDashboardLoader("https://luna.localhost/panel-admin?siteId=luna");
    expect(mocks.getPanelStats).toHaveBeenLastCalledWith(
      runtime.api,
      expect.objectContaining({ storeSlug: "luna" }),
      "7d",
    );

    await runDashboardLoader("https://luna.localhost/panel-admin?siteId=luna&period=30d");
    expect(mocks.getPanelStats).toHaveBeenLastCalledWith(
      runtime.api,
      expect.objectContaining({ storeSlug: "luna" }),
      "30d",
    );

    await expect(
      runDashboardLoader("https://luna.localhost/panel-admin?siteId=luna&period=3d"),
    ).resolves.toMatchObject({ stats: { period: "7d" } });
    expect(mocks.getPanelStats).toHaveBeenLastCalledWith(
      runtime.api,
      expect.objectContaining({ storeSlug: "luna" }),
      "7d",
    );
  });

  it("owner, editor y reader ven el bloque de estadísticas", async () => {
    for (const role of ["owner", "editor", "reader"] as const) {
      setSessionRole(role);
      mocks.getPanelStats.mockResolvedValueOnce(stats7d);
      const callsBefore = mocks.getPanelStats.mock.calls.length;
      const data = await runDashboardLoader();
      const html = renderDashboard(data);
      expect(html, role).toContain('aria-label="Estadísticas de la tienda"');
      expect(html, role).toContain("Añadidos al carrito");
      expect(mocks.getPanelStats.mock.calls.length - callsBefore, role).toBe(1);
    }
  });

  it("un fallo de getPanelStats va por handlePanelLoaderError y la página de error del panel", async () => {
    setSessionRole("owner");
    mocks.getPanelStats.mockRejectedValueOnce(
      new ApiClientError(500, "INTERNAL", "boom", undefined),
    );

    await expect(runDashboardLoader()).rejects.toThrow(
      "throwApiFailure:panel.dashboard_stats_failed",
    );
    expect(mocks.throwApiFailure).toHaveBeenCalledWith(
      runtime,
      expect.any(ApiClientError),
      "panel.dashboard_stats_failed",
    );
  });
});

describe("helpers de estadísticas del panel (issue 155)", () => {
  it("readStatsPeriod acepta 7d/30d y cae a 7d con vacío o inválido", () => {
    expect(readStatsPeriod("")).toBe("7d");
    expect(readStatsPeriod("?period=7d")).toBe("7d");
    expect(readStatsPeriod("?period=30d")).toBe("30d");
    expect(readStatsPeriod("?period=3d")).toBe("7d");
    expect(readStatsPeriod("?period=30d&siteId=luna")).toBe("30d");
  });

  it("statsPeriodHref conserva siteId y solo escribe period para 30d", () => {
    expect(statsPeriodHref("7d", null)).toBe("/panel-admin");
    expect(statsPeriodHref("30d", null)).toBe("/panel-admin?period=30d");
    expect(statsPeriodHref("30d", "luna")).toBe("/panel-admin?period=30d&siteId=luna");
    expect(statsPeriodHref("7d", "luna")).toBe("/panel-admin?siteId=luna");
  });

  it("statsVariation calcula signo, color semántico y «—» neutro si el periodo anterior es 0", () => {
    expect(statsVariation(120, 100)).toEqual({ text: "+20 %", tone: "positive" });
    expect(statsVariation(80, 100)).toEqual({ text: "−20 %", tone: "negative" });
    expect(statsVariation(5, 0)).toEqual({ text: "—", tone: "neutral" });
    expect(statsVariation(0, 0)).toEqual({ text: "—", tone: "neutral" });
    expect(statsVariation(0, 10)).toEqual({ text: "−100 %", tone: "negative" });
    expect(statsVariation(150, 100)).toEqual({ text: "+50 %", tone: "positive" });
    expect(statsVariation(105, 100)).toEqual({ text: "+5 %", tone: "positive" });
  });

  it("conversión vistas→pedidos: porcentaje con coma o «—» sin vistas", () => {
    expect(statsConversionLabel({ productViews: 120, addToCart: 0, whatsappOrders: 3 })).toBe(
      "2,5 %",
    );
    expect(statsConversionLabel({ productViews: 0, addToCart: 0, whatsappOrders: 0 })).toBe("—");
    expect(statsConversionLabel({ productViews: 4, addToCart: 0, whatsappOrders: 1 })).toBe("25 %");
  });

  it("isStatsEmpty solo es true con los tres totales a cero", () => {
    expect(isStatsEmpty({ productViews: 0, addToCart: 0, whatsappOrders: 0 })).toBe(true);
    expect(isStatsEmpty({ productViews: 1, addToCart: 0, whatsappOrders: 0 })).toBe(false);
    expect(isStatsEmpty({ productViews: 0, addToCart: 1, whatsappOrders: 0 })).toBe(false);
    expect(isStatsEmpty({ productViews: 0, addToCart: 0, whatsappOrders: 1 })).toBe(false);
  });

  it("rankTopProducts ordena por vistas descendente y corta en 5", () => {
    const ranked = rankTopProducts(stats7d.topProducts);
    expect(ranked.map((product) => product.name)).toEqual([
      "Sandalia top",
      "Zapato segundo",
      "Bota media",
      "Tacón cuarto",
      "Zapatilla baja",
    ]);
  });

  it("statsDailyChartLabel describe los totales de las tres series y el pico en español", () => {
    expect(statsDailyChartLabel(stats7d.daily)).toBe(
      "Serie diaria del 17/12 al 23/12: 120 vistas, 12 añadidos al carrito y 3 pedidos; máximo de vistas 30 el 18/12.",
    );
    expect(
      statsDailyChartLabel([
        { date: "2026-12-22", productViews: 1, addToCart: 1, whatsappOrders: 1 },
        { date: "2026-12-23", productViews: 0, addToCart: 0, whatsappOrders: 0 },
      ]),
    ).toBe(
      "Serie diaria del 22/12 al 23/12: 1 vista, 1 añadido al carrito y 1 pedido; máximo de vistas 1 el 22/12.",
    );
  });
});

describe("bloque de estadísticas en el dashboard (issue 155)", () => {
  it("muestra el selector 7/30 días en español, por query y conservando ?siteId", () => {
    const html = renderToStaticMarkup(
      createElement(StatsPeriodSelector, { period: "7d", siteId: "luna" }),
    );

    expect(html).toContain('aria-label="Periodo de las estadísticas"');
    expect(html).toContain(">7 días</a>");
    expect(html).toContain(">30 días</a>");
    expect(html).toContain('href="/panel-admin?siteId=luna"');
    expect(html).toContain('href="/panel-admin?period=30d&amp;siteId=luna"');
    expect(html).toMatch(/<a[^>]*aria-current="page"[^>]*>7 días<\/a>/);
    expect(html).not.toMatch(/<a[^>]*aria-current="page"[^>]*>30 días<\/a>/);

    const thirty = renderToStaticMarkup(
      createElement(StatsPeriodSelector, { period: "30d", siteId: null }),
    );
    expect(thirty).toMatch(/<a[^>]*aria-current="page"[^>]*>30 días<\/a>/);
    expect(thirty).not.toMatch(/<a[^>]*aria-current="page"[^>]*>7 días<\/a>/);

    // Sin estado solo-cliente: solo enlaces que navegan por la query.
    expect(periodSelectorSource).not.toContain("useState");
    expect(periodSelectorSource).not.toContain("onClick");
  });

  it("pinta tarjetas con variación % (signo y token de color) y la conversión vistas→pedidos", () => {
    const html = renderBlock(stats7d);

    expect(html).toContain("<article");
    expect(html).toContain(">Vistas</h3>");
    expect(html).toContain(">Añadidos al carrito</h3>");
    expect(html).toContain(">Pedidos</h3>");
    expect(html).toContain(">Conversión vistas → pedidos</h3>");
    expect(html).toContain(">120<");
    expect(html).toContain(">12<");
    expect(html).toContain(">3<");
    expect(html).toContain(">2,5 %<");
    expect(html).toMatch(/class="[^"]*text-success[^"]*"[^>]*>\+20 %</);
    expect(html).toMatch(/class="[^"]*text-text-muted[^"]*"[^>]*>—</);
    expect(html).toContain("vs. periodo anterior");
  });

  it("una variación negativa usa el token de peligro", () => {
    const html = renderBlock({
      ...stats7d,
      totals: { productViews: 80, addToCart: 12, whatsappOrders: 3 },
    });
    expect(html).toMatch(/class="[^"]*text-danger[^"]*"[^>]*>−20 %</);
  });

  it("pinta la serie diaria en SVG propio, accesible, con días legibles y reduced-motion", () => {
    const html = renderBlock(stats7d);

    expect(html).toContain("<svg");
    expect(html).toContain('role="img"');
    expect(html).toContain(
      'aria-label="Serie diaria del 17/12 al 23/12: 120 vistas, 12 añadidos al carrito y 3 pedidos; máximo de vistas 30 el 18/12."',
    );
    expect(html).toContain("17/12");
    expect(html).toContain("23/12");
    expect(html).toContain("motion-reduce:transition-none");
    expect(html).toContain("text-primary");
    expect(html).toContain("text-success");
    expect(html).toContain("text-warning");
    expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(dailyChartSource).not.toMatch(/recharts|chart\.js|chartjs|d3|victory|nivo/i);
  });

  it("la serie de 30 días mantiene todas las barras y etiquetas legibles sin saturar el eje", () => {
    const stats30d = buildThirtyDayStats();
    const html = renderToStaticMarkup(createElement(StatsDailyChart, { days: stats30d.daily }));

    expect(html).toContain('role="img"');
    expect(html).toContain("24/11");
    expect(html).toContain("23/12");
    expect(html).toContain("motion-reduce:transition-none");
    // 30 días con etiquetas seleccionadas: no una por día.
    expect((html.match(/>\d{2}\/\d{2}</g) ?? []).length).toBeLessThan(30);
  });

  it("top 5 productos ordenado por vistas, con nombre y métricas, sin placeholder si no hay thumb", () => {
    const html = renderBlock(stats7d);

    expect(html).toContain("Productos más vistos");
    expect(html).not.toContain("Zueco sexto");
    const names = [
      "Sandalia top",
      "Zapato segundo",
      "Bota media",
      "Tacón cuarto",
      "Zapatilla baja",
    ];
    const positions = names.map((name) => html.indexOf(name));
    expect(positions.every((position) => position >= 0)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
    expect(html).toContain("50 vistas · 5 al carrito · 2 pedidos");
    expect(html).toContain('src="https://bucket.example/thumb.webp"');
    // Un producto sin miniatura no pinta un placeholder de imagen.
    const withoutThumb = renderBlock({
      ...stats7d,
      topProducts: stats7d.topProducts.filter((product) => product.thumbUrl === null).slice(0, 1),
    });
    expect(withoutThumb).not.toContain("<img");
    expect(withoutThumb).toContain("Zapatilla baja");
  });

  it("estado vacío: mensaje en español, sin tarjetas a cero ni serie vacía", () => {
    const html = renderBlock(emptyStats);

    expect(html).toContain("Todavía no hay estadísticas");
    expect(html).not.toContain("Sin actividad en este periodo");
    expect(html).toContain("7 días");
    expect(html).not.toContain("<article");
    expect(html).not.toContain("<svg");
    expect(html).not.toContain('role="img"');
    expect(html).not.toContain("Conversión vistas → pedidos");
    expect(html).not.toContain("Productos más vistos");
  });

  it("vacío con actividad previa en 7d sugiere probar un periodo más largo; en 30d no sugiere nada", () => {
    const chartSeven = renderBlock({
      ...emptyStats,
      previousTotals: { productViews: 40, addToCart: 5, whatsappOrders: 2 },
      topProducts: stats7d.topProducts,
    });
    expect(chartSeven).toContain("Sin actividad en este periodo");
    expect(chartSeven).not.toContain("Todavía no hay estadísticas");
    expect(chartSeven).not.toContain("Cuando tu tienda reciba visitas");
    expect(chartSeven).toContain(
      "No hubo vistas, añadidos al carrito ni pedidos en este periodo. Prueba con un periodo más largo.",
    );
    expect(chartSeven).not.toContain("<article");
    expect(chartSeven).not.toContain("<svg");
    expect(chartSeven).not.toContain('role="img"');
    expect(chartSeven).not.toContain("Productos más vistos");
    expect(chartSeven).toContain("Datos en UTC · se actualizan cada hora");
    expect(chartSeven).toContain("7 días");

    const stats30d = buildThirtyDayStats();
    const chartThirty = renderBlock({
      ...stats30d,
      totals: { productViews: 0, addToCart: 0, whatsappOrders: 0 },
      previousTotals: { productViews: 40, addToCart: 5, whatsappOrders: 2 },
      daily: stats30d.daily.map((day) => ({
        date: day.date,
        productViews: 0,
        addToCart: 0,
        whatsappOrders: 0,
      })),
      topProducts: stats7d.topProducts,
    });
    expect(chartThirty).toContain("Sin actividad en este periodo");
    expect(chartThirty).toContain(
      "No hubo vistas, añadidos al carrito ni pedidos en los últimos 30 días.",
    );
    expect(chartThirty).not.toContain("Prueba con un periodo más largo");
    expect(chartThirty).not.toContain("Todavía no hay estadísticas");
    expect(chartThirty).not.toContain("<article");
    expect(chartThirty).not.toContain("<svg");
    expect(chartThirty).not.toContain('role="img"');
    expect(chartThirty).not.toContain("Productos más vistos");
    expect(chartThirty).toContain("Datos en UTC · se actualizan cada hora");
    expect(chartThirty).toContain("30 días");
  });

  it("muestra la nota visible de UTC y actualización horaria", () => {
    for (const stats of [stats7d, emptyStats]) {
      expect(renderBlock(stats)).toContain("Datos en UTC · se actualizan cada hora");
    }
  });

  it("ordena el bloque: estadísticas, conteos del catálogo, «Primeros pasos» y «Tu tienda»", async () => {
    setSessionRole("owner");
    const data = await runDashboardLoader();
    const html = renderDashboard(data);

    const statsIndex = html.indexOf('aria-label="Estadísticas de la tienda"');
    const countsIndex = html.indexOf('aria-label="Conteos de la tienda"');
    const stepsIndex = html.indexOf(">Primeros pasos<");
    const storeIndex = html.indexOf(">Tu tienda<");

    expect(statsIndex).toBeGreaterThan(-1);
    expect(countsIndex).toBeGreaterThan(statsIndex);
    expect(stepsIndex).toBeGreaterThan(countsIndex);
    expect(storeIndex).toBeGreaterThan(stepsIndex);
  });

  it("«Primeros pasos» sigue igual (sin ocultarse ni botón de descarte) y quita «Editar el hero» de «Tu tienda»", async () => {
    setSessionRole("owner");
    const data = await runDashboardLoader();
    const html = renderDashboard(data);

    expect(html).toContain("Publica tu primer producto");
    expect(html).toContain("Añade un slide al hero");
    expect(html).toContain(">Editar hero<");
    expect(html).not.toContain("Ocultar");
    expect(html).not.toContain("Editar el hero");
    expect(html).toContain('href="/panel-admin/settings?siteId=luna"');
    expect(html).toContain(">Ajustes de la tienda<");

    const editor = renderDashboard(
      await (async () => {
        setSessionRole("editor");
        return runDashboardLoader();
      })(),
    );
    expect(editor).not.toContain("Editar el hero");
    expect(editor).toContain("Ajustes de la tienda");
    expect(editor).toContain(">Editar hero<");

    const reader = renderDashboard(
      await (async () => {
        setSessionRole("reader");
        return runDashboardLoader();
      })(),
    );
    expect(reader).not.toContain("Editar el hero");
    expect(reader).not.toContain("Ajustes de la tienda");
    expect(reader).toContain("Solo lectura");
  });

  it("el HTML del bloque no introduce estado cliente ni peticiones en el navegador", () => {
    expect(statsBlockSource).not.toContain("useState");
    expect(statsBlockSource).not.toContain("useEffect");
    expect(statsBlockSource).not.toContain("fetch(");
  });
});
