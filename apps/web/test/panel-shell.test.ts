import type { PanelStore, StoreRole } from "@tucatalogo/types";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";

import panelShellSource from "../app/components/panel/panel-shell.tsx?raw";
import { PanelShell } from "../app/components/panel/panel-shell";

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

function renderPanel({
  mode = "light" as "light" | "dark",
  siteId = null as string | null,
  role = "owner" as StoreRole,
  storeOverrides = {} as Partial<PanelStore>,
} = {}): string {
  const router = createMemoryRouter(
    [
      {
        path: "/panel-admin/*",
        element: createElement(PanelShell, {
          store: { ...panelStore, ...storeOverrides },
          user: { name: "Dueña", email: "owner@example.com" },
          role,
          mode,
          siteId,
          children: createElement("p", { "data-panel-content": "true" }, "Panel"),
        }),
      },
    ],
    { initialEntries: ["/panel-admin/productos"] },
  );
  return renderToStaticMarkup(createElement(RouterProvider, { router }));
}

function tagContent(html: string, tag: "aside" | "header"): string {
  return html.match(new RegExp(`<${tag}[\\s\\S]*?</${tag}>`))?.[0] ?? "";
}

describe("PanelShell — logout en el sidebar y toggle unificado (#40)", () => {
  it("renderiza «Cerrar sesión» en el sidebar de escritorio y lo quita del header", () => {
    const html = renderPanel();
    const aside = tagContent(html, "aside");
    const header = tagContent(html, "header");

    expect(aside).toContain('action="/panel-admin/logout"');
    expect(aside).toContain('method="post"');
    expect(aside).toContain("Ver tienda");
    expect(aside).toContain("Cerrar sesión");

    const logoutButton = aside.match(/<button[^>]*>[\s\S]*?Cerrar sesión[\s\S]*?<\/button>/)?.[0] ?? "";
    expect(logoutButton).toContain('type="submit"');
    expect(logoutButton).toContain("min-h-11");

    expect(header).not.toContain("Salir");
    expect(header).not.toContain("Cerrar sesión");
    expect(header).not.toContain("logout");
    expect(html).not.toContain("Salir");
  });

  it("el diálogo móvil también ofrece «Cerrar sesión» junto a «Ver tienda»", () => {
    const dialog =
      panelShellSource.match(/<DialogContent[\s\S]*?<\/DialogContent>/)?.[0] ?? "";

    const actions =
      panelShellSource.match(/function SidebarSessionActions[\s\S]*?export function PanelShell/)?.[0] ??
      "";

    expect(dialog).toContain("<SidebarSessionActions");
    expect(panelShellSource.match(/<SidebarSessionActions/g)).toHaveLength(2);
    expect(actions).toContain("Ver tienda");
    expect(actions).toContain("Cerrar sesión");
    expect(actions).toContain('panelHref("logout"');
  });

  it("el toggle del panel reutiliza el control luna/sol sin texto con la action del panel", () => {
    const light = renderPanel({ mode: "light", siteId: "luna" });
    const lightHeader = tagContent(light, "header");

    expect(lightHeader).toContain('action="/panel-admin/mode?siteId=luna"');
    expect(lightHeader).not.toContain('action="/color-mode"');
    expect(lightHeader).toContain('method="post"');
    expect(lightHeader).toContain('name="color_mode"');
    expect(lightHeader).toContain('value="dark"');
    expect(lightHeader).toContain('name="redirectTo"');
    expect(lightHeader).toContain('aria-label="Activar modo oscuro"');
    expect(lightHeader).toContain("size-11");
    expect(lightHeader).toContain("sm:size-10");
    expect(lightHeader).toContain("focus-visible:ring-2");
    expect(lightHeader).not.toContain(">Oscuro<");
    expect(lightHeader).not.toContain(">Claro<");
    expect(lightHeader).not.toContain("Usar modo");

    const dark = renderPanel({ mode: "dark" });
    const darkHeader = tagContent(dark, "header");
    expect(darkHeader).toContain('name="color_mode"');
    expect(darkHeader).toContain('value="light"');
    expect(darkHeader).toContain('aria-label="Activar modo claro"');
    expect(darkHeader).not.toContain(">Claro<");
    expect(darkHeader).not.toContain(">Oscuro<");
  });
});

describe("PanelShell — navegación y avisos por rol (#86)", () => {
  it("owner ve Ajustes, Miembros y el CTA Reactivar si la tienda está suspendida por owner", () => {
    const html = renderPanel({
      role: "owner",
      storeOverrides: { status: "suspended", suspendedBy: "owner" },
    });
    const aside = tagContent(html, "aside");
    const header = tagContent(html, "header");

    expect(header).toContain("Dueño");
    expect(aside).toContain('href="/panel-admin/settings"');
    expect(aside).toContain('href="/panel-admin/miembros"');
    expect(aside).toContain("Ajustes");
    expect(aside).toContain("Miembros");
    expect(html).toContain("Tu tienda está suspendida");
    expect(html).toContain("Reactivar");
  });

  it("editor ve Ajustes pero no Miembros ni CTA Reactivar", () => {
    const html = renderPanel({
      role: "editor",
      storeOverrides: { status: "suspended", suspendedBy: "owner" },
    });
    const aside = tagContent(html, "aside");
    const header = tagContent(html, "header");

    expect(header).toContain("Editor");
    expect(aside).toContain('href="/panel-admin/settings"');
    expect(aside).not.toContain('href="/panel-admin/miembros"');
    expect(aside).not.toContain("Miembros");
    expect(html).not.toContain("Reactivar");
  });

  it("reader ve Dashboard/Productos/Categorías/Hero/Enlaces sin Ajustes ni Miembros", () => {
    const html = renderPanel({
      role: "reader",
      storeOverrides: { status: "suspended", suspendedBy: "owner" },
    });
    const aside = tagContent(html, "aside");
    const header = tagContent(html, "header");

    expect(header).toContain("Lector");
    expect(aside).toContain("Dashboard");
    expect(aside).not.toContain("Resumen");
    expect(aside).toContain('href="/panel-admin"');
    expect(aside).toContain("Productos");
    expect(aside).toContain("Categorías");
    expect(aside).toContain("Hero");
    expect(aside).toContain("Enlaces");
    expect(aside).not.toContain('href="/panel-admin/settings"');
    expect(aside).not.toContain("Ajustes");
    expect(aside).not.toContain('href="/panel-admin/miembros"');
    expect(aside).not.toContain("Miembros");
    expect(html).not.toContain("Reactivar");
  });

  it("«Dashboard» sustituye a «Resumen» en escritorio y diálogo móvil sin cambiar la ruta", () => {
    const aside = tagContent(renderPanel(), "aside");
    const dialog =
      panelShellSource.match(/<DialogContent[\s\S]*?<\/DialogContent>/)?.[0] ?? "";

    expect(aside).toContain(">Dashboard<");
    expect(aside).not.toContain("Resumen");
    expect(dialog).toContain("<NavList");
    expect(panelShellSource.match(/<NavList/g)).toHaveLength(2);
    expect(panelShellSource).toContain('{ to: "", label: "Dashboard", end: true }');
    expect(panelShellSource).not.toContain('label: "Resumen"');
  });
});
