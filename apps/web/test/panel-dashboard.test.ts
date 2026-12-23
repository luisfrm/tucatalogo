import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it, vi } from "vitest";

vi.mock("~/lib/runtime.server", () => ({
  createRequestRuntime: vi.fn(),
  resolveStoreRequest: vi.fn(),
  throwApiFailure: vi.fn(),
  fail: vi.fn(),
}));

import PanelDashboard, { meta } from "../app/routes/panel-admin/dashboard";

const dashboardData = {
  role: "owner",
  permissions: {
    canWriteProducts: true,
    canWriteHero: true,
    canReadSettings: true,
  },
  store: {
    name: "Luna",
    slug: "luna",
    status: "active",
    themeId: "rose",
    whatsappNumber: null,
  },
  siteId: null,
  counts: {
    totalProducts: 2,
    activeProducts: 1,
    hiddenProducts: 1,
    categories: 1,
    slides: 1,
    activeSlides: 1,
  },
  checklist: [],
  stats: {
    period: "7d" as const,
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
  },
  flash: null,
};

type DashboardData = typeof dashboardData;

function renderDashboard(data: DashboardData = dashboardData): string {
  const router = createMemoryRouter(
    [
      {
        path: "/panel-admin",
        element: createElement(PanelDashboard as never, { loaderData: data } as never),
      },
    ],
    { initialEntries: ["/panel-admin"] },
  );
  return renderToStaticMarkup(createElement(RouterProvider, { router }));
}

describe("PanelDashboard — «Dashboard» y tarjeta «Tu tienda» (#144)", () => {
  it("usa Dashboard en eyebrow y <title>, y muestra la URL pública copiable sin Dirección ni Estado", () => {
    const html = renderDashboard();
    const metas = meta({ matches: [{ loaderData: dashboardData }] } as never) as Array<{
      title?: string;
    }>;

    expect(metas[0]?.title).toBe("Dashboard · Luna");
    expect(html).toContain(">Dashboard<");
    expect(html).not.toContain(">Resumen<");
    expect(html).toMatch(
      /<dd[^>]*select-all[^>]*>https:\/\/luna\.tucatalogo\.live<\/dd>/,
    );
    expect(html).not.toContain('href="https://luna.tucatalogo.live"');
    expect(html).toContain(">Tema<");
    expect(html).not.toMatch(/>Dirección</);
    expect(html).not.toMatch(/>Estado</);
    expect(html).not.toContain(">active<");
  });

  it("mantiene los botones de la tarjeta según permisos y sin «Editar el hero»", () => {
    const owner = renderDashboard();
    expect(owner).toContain('href="/panel-admin/settings"');
    expect(owner).not.toContain("Editar el hero");

    const reader = renderDashboard({
      ...dashboardData,
      role: "reader",
      permissions: {
        canWriteProducts: false,
        canWriteHero: false,
        canReadSettings: false,
      },
    });
    expect(reader).toContain("https://luna.tucatalogo.live");
    expect(reader).not.toContain('href="/panel-admin/settings"');
    expect(reader).not.toContain("Editar el hero");
  });

  it("con la tienda suspendida el dashboard sigue accesible y sin el enum crudo", () => {
    const html = renderDashboard({
      ...dashboardData,
      store: { ...dashboardData.store, status: "suspended" },
    });

    expect(html).toContain("Suspendida");
    expect(html).toContain("https://luna.tucatalogo.live");
    expect(html).not.toContain(">suspended<");
    expect(html).not.toMatch(/>Estado</);
  });

  it("el <title> cae a Dashboard · Panel si no hay nombre de tienda", () => {
    const metas = meta({ matches: [{ loaderData: {} }] } as never) as Array<{
      title?: string;
    }>;
    expect(metas[0]?.title).toBe("Dashboard · Panel");
  });
});
