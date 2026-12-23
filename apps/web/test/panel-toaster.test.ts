import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";

import type { PanelStore } from "@tucatalogo/types";

import { PanelShell } from "../app/components/panel/panel-shell";
import {
  PANEL_TOASTER_Z_INDEX,
  PanelToaster,
} from "../app/components/panel/panel-toaster";
import panelToasterSource from "../app/components/panel/panel-toaster.tsx?raw";
import panelShellSource from "../app/components/panel/panel-shell.tsx?raw";
import storefrontShellSource from "../app/components/storefront-shell.tsx?raw";
import panelUiSource from "../app/components/panel/panel-ui.tsx?raw";
import packageJsonSource from "../package.json?raw";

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

function renderPanelShell(): string {
  const router = createMemoryRouter(
    [
      {
        path: "/panel-admin/*",
        element: createElement(PanelShell, {
          store: panelStore,
          user: { name: "Dueña", email: "owner@example.com" },
          role: "owner",
          mode: "light",
          siteId: null,
          children: createElement("p", { "data-panel-content": "true" }, "Panel"),
        }),
      },
    ],
    { initialEntries: ["/panel-admin/productos"] },
  );
  return renderToStaticMarkup(createElement(RouterProvider, { router }));
}

describe("PanelToaster con Sonner (#101)", () => {
  it("sonner está fijado con versión exacta en apps/web", () => {
    const pkg = JSON.parse(packageJsonSource) as { dependencies?: Record<string, string> };

    expect(pkg.dependencies?.sonner).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it("hay un solo <Toaster /> y solo se monta desde el marco del panel", () => {
    expect(panelToasterSource.match(/<Toaster/g)).toHaveLength(1);
    expect(panelShellSource.match(/<PanelToaster/g)).toHaveLength(1);
    expect(storefrontShellSource).not.toContain("PanelToaster");
    expect(panelUiSource).not.toContain("export function PanelToast");
  });

  it("usa tokens del panel, etiquetas accesibles en español, top-right y z-index sobre overlays", () => {
    for (const token of [
      "--color-surface",
      "--color-text",
      "--color-border",
      "--color-success",
      "--color-danger",
      "--radius-md",
    ]) {
      expect(panelToasterSource, token).toContain(token);
    }
    expect(panelToasterSource).toContain('position="top-right"');
    expect(panelToasterSource).toContain("Notificaciones del panel");
    expect(panelToasterSource).toContain("Cerrar notificación");
    expect(panelToasterSource).toContain("visibleToasts={1}");
    expect(panelToasterSource).toContain("z-[70]");
    expect(PANEL_TOASTER_Z_INDEX).toBeGreaterThan(60);
    expect(panelToasterSource).toContain("pointerEvents");
    expect(panelToasterSource).not.toContain("pointer-events-none");
  });

  it("respeta prefers-reduced-motion con clases reales y no usa window/matchMedia en render", () => {
    expect(panelToasterSource).toContain("motion-reduce:transition-none");
    expect(panelToasterSource).toContain("motion-reduce:animate-none");
    expect(panelToasterSource).toContain("useState(false)");
    expect(panelToasterSource).toContain("useEffect");
    expect(panelToasterSource).not.toContain("window");
    expect(panelToasterSource).not.toContain("matchMedia");
  });

  it("SSR: no pinta markup de Sonner ni rompe el render del panel o storefront", () => {
    expect(renderToStaticMarkup(createElement(PanelToaster))).toBe("");

    const panel = renderPanelShell();
    expect(panel).toContain('data-panel-content="true"');
    expect(panel).not.toContain("data-sonner-toaster");
    expect(panel).not.toContain("aria-live=\"polite\"");

    // El shell del storefront no importa Sonner: su Toaster propio
    // (`StorefrontToaster`, #151) se monta en root, y el panel no lo monta.
    expect(storefrontShellSource).not.toContain("sonner");
    expect(panelShellSource).not.toContain("StorefrontToaster");
    expect(panel).not.toContain("Producto agregado al carrito.");
  });
});
