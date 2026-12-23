import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import {
  STOREFRONT_TOASTER_Z_INDEX,
  StorefrontToaster,
} from "../app/components/storefront-toaster";
import storefrontToasterSource from "../app/components/storefront-toaster.tsx?raw";
import rootSource from "../app/root.tsx?raw";
import panelShellSource from "../app/components/panel/panel-shell.tsx?raw";
import panelToasterSource from "../app/components/panel/panel-toaster.tsx?raw";
import cartToastSource from "../app/lib/cart-toast.ts?raw";

describe("StorefrontToaster (#151)", () => {
  it("SSR-safe: renderToStaticMarkup no pinta markup de Sonner", () => {
    const html = renderToStaticMarkup(createElement(StorefrontToaster));
    expect(html).toBe("");
    expect(storefrontToasterSource).toContain("useState(false)");
    expect(storefrontToasterSource).toContain("useEffect");
    expect(storefrontToasterSource).not.toContain("window");
    expect(storefrontToasterSource).not.toContain("matchMedia");
  });

  it("un solo <Toaster />, arriba-derecha, z-[70] sobre FAB, hoja y NavigationProgress", () => {
    expect(storefrontToasterSource.match(/<Toaster/g)).toHaveLength(1);
    expect(storefrontToasterSource).toContain('position="top-right"');
    expect(storefrontToasterSource).toContain("z-[70]");
    expect(STOREFRONT_TOASTER_Z_INDEX).toBeGreaterThan(60);
    expect(storefrontToasterSource).toContain("pointerEvents");
    expect(storefrontToasterSource).not.toContain("pointer-events-none");
  });

  it("usa tokens del tema del storefront y etiquetas en español; respeta reduced motion", () => {
    for (const token of [
      "--color-surface",
      "--color-text",
      "--color-border",
      "--color-success",
      "--radius-card",
    ]) {
      expect(storefrontToasterSource, token).toContain(token);
    }
    // No reutiliza el toaster ni las etiquetas del panel.
    expect(storefrontToasterSource).not.toContain("PanelToaster");
    expect(storefrontToasterSource).not.toContain("Notificaciones del panel");
    expect(storefrontToasterSource).toContain('"Notificaciones"');
    expect(storefrontToasterSource).toContain('"Cerrar notificación"');
    expect(storefrontToasterSource).toContain("motion-reduce:transition-none");
    expect(storefrontToasterSource).toContain("motion-reduce:animate-none");
    expect(storefrontToasterSource).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });

  it("se monta solo en root (rama storefront) y nunca desde el marco del panel", () => {
    expect(rootSource.match(/<StorefrontToaster/g)).toHaveLength(2);
    expect(panelShellSource).not.toContain("StorefrontToaster");
    expect(panelToasterSource).not.toContain("StorefrontToaster");
    expect(cartToastSource).toContain('from "sonner"');
  });
});
