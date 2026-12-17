import { describe, expect, it } from "vitest";

import linksSource from "../app/routes/panel-admin/links.tsx?raw";
import shellSource from "../app/components/panel/panel-shell.tsx?raw";
import routesSource from "../app/routes.ts?raw";
import homeSource from "../app/routes/home.tsx?raw";
import rootSource from "../app/root.tsx?raw";

describe("/panel-admin/enlaces (UI y ruta)", () => {
  it("registra la ruta y la incluye en la navegación del panel", () => {
    expect(routesSource).toContain('route("enlaces", "routes/panel-admin/links.tsx")');
    expect(shellSource).toContain('{ to: "enlaces", label: "Enlaces" }');
  });

  it("ofrece CRUD accesible en español con límites del contrato", () => {
    expect(linksSource).toContain('name="label"');
    expect(linksSource).toContain('name="url"');
    expect(linksSource).toContain("maxLength={40}");
    expect(linksSource).toContain("maxLength={500}");
    expect(linksSource).toContain("createFieldErrors.label");
    expect(linksSource).toContain("createFieldErrors.url");
    expect(linksSource).toContain("editingErrors.label");
    expect(linksSource).toContain("editingErrors.url");
    expect(linksSource).toContain("ConfirmDeleteDialog");
    expect(linksSource).toContain('intent="delete"');
    expect(linksSource).toContain('name="intent" value="reorder"');
    expect(linksSource).toContain('name="intent" value="update"');
    expect(linksSource).toContain("Enlaces");
    expect(linksSource).toContain("Has alcanzado el máximo");
    expect(linksSource).toContain("Guardar");
    expect(linksSource).toContain("Eliminar");
  });

  it("los presets rellenan label/url editables y muestran el error de campo desde el mapa único", () => {
    expect(linksSource).toContain('from "~/lib/link-presets"');
    expect(linksSource).toContain("LINK_PRESETS");
    expect(linksSource).toContain("CLEAR_LINK_PRESET");
    expect(linksSource).toContain("resolveLinkPreset");
    expect(linksSource).toContain("whatsappNumber");
    expect(linksSource).toContain("labelInputRef");
    expect(linksSource).toContain("urlInputRef");
    expect(linksSource).toContain('aria-label="Sugerencias de enlace"');
    expect(linksSource).toContain('type="button"');
    expect(linksSource).toContain('id="link-preset-input"');
    expect(linksSource).toContain("link-preset-input-error");
    // Solo rellena: el envío sigue siendo el intent=create existente.
    expect(linksSource).toContain('name="intent" value="create"');
    expect(linksSource.match(/name="intent"/g)?.length).toBe(4);
    // El copy del error sale de panelErrorCopy (mapa único de @tucatalogo/shared).
    expect(linksSource).toContain('panelErrorCopy("VALIDATION_ERROR", presetErrorReason)');
    expect(linksSource).not.toContain("LINK_WHATSAPP_NUMBER_INVALID:");
    expect(linksSource).not.toContain("LINK_USERNAME_INVALID:");
  });

  it("es neutral: sin <style>, data-theme ni fuentes decorativas", () => {
    expect(linksSource).not.toContain("<style");
    expect(linksSource).not.toContain("data-theme=");
    expect(linksSource).not.toContain("fontFaceCss");
  });
});

describe("home linktree en lugar del 302", () => {
  it("root ya no redirige `/` a /catalogo y conserva el 301 de /productos", () => {
    expect(rootSource).not.toContain("catalogRedirect");
    expect(rootSource).toContain("legacyProductsRedirect");
    expect(rootSource).toContain("bio: store.bio");
  });

  it("la home renderiza el linktree y no redirige", () => {
    expect(homeSource).not.toContain("redirect(");
    expect(homeSource).not.toContain("catalogRedirect");
    expect(homeSource).toContain("listPublicStoreLinks");
    expect(homeSource).toContain("Linktree");
    expect(homeSource).toContain("seoDescriptors");
  });
});
