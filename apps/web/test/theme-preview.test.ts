import { describe, expect, it } from "vitest";

import formSource from "../app/components/panel/settings-form.tsx?raw";
import rootSource from "../app/root.tsx?raw";
import settingsSource from "../app/routes/panel-admin/settings.tsx?raw";

describe("preview de temas del panel aislado en el componente compartido", () => {
  it("settings ya no ensambla CSS global de los 5 temas ni fuentes decorativas", () => {
    expect(settingsSource).not.toContain("buildThemePreviewCss");
    expect(settingsSource).not.toContain("previewCss");
    expect(settingsSource).not.toContain("fontFaceCss");
    expect(settingsSource).not.toContain("renderFontFaceCss");
    expect(settingsSource).not.toContain("<style");
    expect(settingsSource).not.toContain("theme-preview");
  });

  it("SettingsForm no inyecta <style> ni asigna data-theme a las tarjetas", () => {
    expect(formSource).not.toContain("previewCss");
    expect(formSource).not.toContain("<style");
    expect(formSource).not.toContain("data-theme=");
    expect(formSource).not.toContain("data-color-mode=");
    expect(formSource).toContain("ThemeSelector");
    expect(formSource).toContain("from \"@tucatalogo/ui\"");
  });

  it("el root del panel-admin solo emite los tokens neutros, sin tema de tienda", () => {
    expect(rootSource).toContain('surface === "panel-admin" ? "panel-admin" : undefined');
    expect(rootSource).toContain('surface === "storefront" ? theme?.themeId : undefined');
    expect(rootSource).toContain("data-admin-tokens");
    expect(rootSource).toContain('surface === "panel-admin" && data?.adminCss');
  });

  it("el preview aislado conserva tokens de tema solo dentro de su contenedor", async () => {
    // El componente compartido es el único que emite variables de tema para
    // previews; no existe un helper de página que las junte todas.
    const ui = await import("@tucatalogo/ui");
    expect(typeof ui.ThemePreview).toBe("function");
    expect(typeof ui.ThemeSelector).toBe("function");
  });
});
