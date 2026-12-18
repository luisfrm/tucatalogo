import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";

import type { PanelStore } from "@tucatalogo/types";
import { NavigationPendingProvider, type NavigationFlags } from "@tucatalogo/ui";

import { PanelShell } from "../app/components/panel/panel-shell";
import panelShellSource from "../app/components/panel/panel-shell.tsx?raw";
import { StorefrontShell } from "../app/components/storefront-shell";
import type { StoreSummary } from "../app/lib/store-context";

const idlePending: NavigationFlags = {
  isNavigating: false,
  isRouteChange: false,
  targetPathname: null,
  showPending: false,
};

const baseStore: StoreSummary = {
  slug: "lushop",
  name: "LuShop",
  logoUrl: null,
  faviconUrl: null,
  appleTouchIconUrl: null,
  currency: "USD",
  hasWhatsapp: true,
  whatsappNumber: "584121234567",
  address: null,
  phone: null,
  bio: null,
};

const panelStore: PanelStore = {
  id: "store-1",
  slug: "luna",
  name: "Luna",
  status: "active",
  suspendedBy: null,
  suspendedReason: null,
  suspendedAt: null,
  themeId: "rose",
  address: null,
  phone: null,
  bio: null,
  colorModeDefault: "light",
  currency: "USD",
  whatsappNumber: null,
  whatsappMessageTemplate: null,
  logoKey: null,
  logoUrl: null,
  faviconKey: null,
  faviconUrl: null,
  appleTouchIconKey: null,
  appleTouchIconUrl: null,
  plan: "mvp",
  owner: { id: "owner-1", email: "owner@example.com", name: "Dueña" },
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

function renderAt(path: string, element: React.ReactElement): string {
  const router = createMemoryRouter([{ path: "*", element }], { initialEntries: [path] });
  return renderToStaticMarkup(createElement(RouterProvider, { router }));
}

function mainOf(html: string): string {
  return html.match(/<main[\s\S]*<\/main>/)?.[0] ?? "";
}

function renderStorefront(pending: NavigationFlags, path = "/catalogo"): string {
  return renderAt(
    path,
    createElement(
      NavigationPendingProvider,
      {
        value: pending,
        children: createElement(StorefrontShell, {
          store: baseStore,
          categories: [],
          mode: "light",
          siteId: null,
          children: createElement("p", { "data-content": "true" }, "Contenido"),
        }),
      },
    ),
  );
}

function renderPanel(
  pending: NavigationFlags,
  path = "/panel-admin",
  storeOverrides: Partial<PanelStore> = {},
): string {
  return renderAt(
    path,
    createElement(
      NavigationPendingProvider,
      {
        value: pending,
        children: createElement(PanelShell, {
          store: { ...panelStore, ...storeOverrides },
          user: { name: "Dueña", email: "owner@example.com" },
          role: "owner",
          mode: "light",
          siteId: null,
          children: createElement("div", { "data-panel-content": "true" }, "Panel"),
        }),
      },
    ),
  );
}

describe("StorefrontShell con loading de navegación (#32)", () => {
  it("cross-route: muestra skeleton del destino, oculta el Outlet saliente y conserva header/footer", () => {
    const html = renderStorefront(
      {
        isNavigating: true,
        isRouteChange: true,
        targetPathname: "/catalogo",
        showPending: true,
      },
      "/producto/zapato",
    );

    const main = mainOf(html);
    expect(main).toContain('role="status"');
    expect(main).toContain("Cargando pantalla…");
    expect(main).toContain('data-skeleton-kind="catalog"');
    expect(main).toMatch(/<main[^>]*aria-busy="true"/);
    expect(main).toMatch(/<div[^>]*hidden=""[^>]*aria-hidden="true"[^>]*>[\s\S]*data-content="true"/);
    // Chrome intacto: header con buscador y footer siguen presentes.
    expect(html).toContain('role="search"');
    expect(html).toContain("<footer");
    expect(main).not.toContain("opacity-60");
  });

  it("same-route: sin skeleton, atenúa el contenido y marca aria-busy", () => {
    const html = renderStorefront(
      {
        isNavigating: true,
        isRouteChange: false,
        targetPathname: "/catalogo",
        showPending: true,
      },
      "/catalogo",
    );

    const main = mainOf(html);
    expect(main).not.toContain("Cargando pantalla…");
    expect(main).not.toContain('role="status"');
    expect(main).toMatch(/<main[^>]*aria-busy="true"/);
    expect(main).toContain("opacity-60");
    expect(main).toContain("motion-reduce:transition-none");
    expect(main).not.toContain("hidden");
    expect(main).toContain('data-content="true"');
  });

  it("idle: sin skeleton, sin aria-busy y sin atenuación", () => {
    const html = renderStorefront(idlePending, "/catalogo");

    const main = mainOf(html);
    expect(main).not.toContain("Cargando pantalla…");
    expect(main).not.toContain("aria-busy");
    expect(main).not.toContain("opacity-60");
    expect(main).toContain("opacity-100");
    expect(main).not.toContain("hidden");
    expect(main).toContain('data-content="true"');
  });
});

describe("PanelShell con loading de navegación (#32)", () => {
  it("cross-route: muestra skeleton del destino y oculta el contenido saliente con chrome intacto", () => {
    const html = renderPanel(
      {
        isNavigating: true,
        isRouteChange: true,
        targetPathname: "/panel-admin/settings",
        showPending: true,
      },
      "/panel-admin",
    );

    const main = mainOf(html);
    expect(main).toContain("Cargando pantalla…");
    expect(main).toContain('data-skeleton-kind="panel-form"');
    expect(main).toMatch(/<main[^>]*aria-busy="true"/);
    expect(main).toMatch(
      /<div[^>]*hidden=""[^>]*aria-hidden="true"[^>]*>[\s\S]*data-panel-content="true"/,
    );
    // Sidebar y header del panel siguen presentes.
    expect(html).toContain("Productos");
    expect(html).toContain("Cerrar sesión");
    expect(html).not.toContain("Salir");
    expect(html).toContain("<aside");
  });

  it("idle: no añade skeleton ni oculta el contenido", () => {
    const html = renderPanel(idlePending, "/panel-admin");

    const main = mainOf(html);
    expect(main).not.toContain("Cargando pantalla…");
    expect(main).not.toContain("aria-busy");
    expect(main).not.toContain("hidden");
    expect(main).toContain('data-panel-content="true"');
  });
});

describe("PanelShell brand y menú móvil (#39)", () => {
  it("el sidebar muestra solo el nombre de la tienda, no el slug", () => {
    const html = renderPanel(idlePending, "/panel-admin");
    const aside = html.match(/<aside[\s\S]*<\/aside>/)?.[0] ?? "";

    expect(aside).not.toBe("");
    expect(aside).toContain("Luna");
    expect(aside).not.toContain("luna");
    expect(aside).toContain("Ver tienda");
    expect(aside).toContain("Abrir menú del panel");
  });

  it("el nombre largo se trunca sin romper el layout del sidebar", () => {
    const longName = "Tienda con un nombre muy largo que no cabe en el sidebar";
    const html = renderPanel(idlePending, "/panel-admin", { name: longName });
    const aside = html.match(/<aside[\s\S]*<\/aside>/)?.[0] ?? "";

    expect(aside).toContain(longName);
    expect(aside).toContain("min-w-0");
    expect(aside).toContain("truncate");
    expect(aside).not.toContain("luna");
  });

  it("el diálogo móvil conserva su título y «Ver tienda» sin pintar el slug", () => {
    expect(panelShellSource).not.toContain("store.slug");
    expect(panelShellSource).toContain("<DialogTitle>{store.name}</DialogTitle>");

    // «Ver tienda» vive en SidebarSessionActions, compartido por escritorio y diálogo móvil.
    const actions = panelShellSource.slice(
      panelShellSource.indexOf("function SidebarSessionActions"),
      panelShellSource.indexOf("export function PanelShell"),
    );
    expect(actions).toContain("Ver tienda");
    expect(panelShellSource.match(/<SidebarSessionActions/g)).toHaveLength(2);

    const mobileDialog = panelShellSource.slice(panelShellSource.indexOf("<DialogContent"));
    expect(mobileDialog).toContain("<SidebarSessionActions");
    expect(mobileDialog).toContain("NavList");
    expect(mobileDialog).not.toContain("store.slug");
  });
});
