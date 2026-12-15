import { describe, expect, it } from "vitest";

import { parseSignupDraft } from "../app/features/signup/draft";
import picker from "../app/features/signup/theme-picker.tsx?raw";
import preview from "../app/components/real-storefront-preview.tsx?raw";
import home from "../app/routes/home.tsx?raw";
import registro from "../app/routes/registro.tsx?raw";
import root from "../app/root.tsx?raw";

describe("registro y landing sin color principal customizable", () => {
  it("el paso de tema no ofrece selector de color", () => {
    expect(picker).not.toContain('name="primaryColor"');
    expect(picker).not.toContain('type="color"');
    expect(picker).not.toMatch(/Color principal/i);
    expect(picker).not.toContain("onPrimaryColorChange");
  });

  it("el POST de registro no incluye primaryColor", () => {
    expect(registro).not.toContain("primaryColor");
  });

  it("la preview usa tokens estáticos del tema", () => {
    expect(preview).not.toContain("primaryColor");
    expect(preview).not.toContain("applyPrimaryColor");
    expect(root).not.toContain("primaryColor");
  });

  it("la home no promete personalizar el color principal", () => {
    expect(home).not.toMatch(/Personaliza el color principal/i);
    expect(home).not.toMatch(/tu color de marca/i);
    expect(home).not.toMatch(/el color de marca/i);
  });

  it("ignora un borrador legado con primaryColor sin romper el flujo", () => {
    const legacy = JSON.stringify({
      name: "Ana",
      email: "ana@example.test",
      storeName: "Tienda Ana",
      slug: "tienda-ana",
      currency: "USD",
      themeId: "rose",
      primaryColor: "#C09299",
    });
    const parsed = parseSignupDraft(legacy);
    expect(parsed).toEqual({
      name: "Ana",
      email: "ana@example.test",
      storeName: "Tienda Ana",
      slug: "tienda-ana",
      currency: "USD",
      themeId: "rose",
    });
    expect(parsed).not.toHaveProperty("primaryColor");
    expect(parseSignupDraft("{roto")).toBeNull();
    expect(parseSignupDraft("null")).toBeNull();
  });
});

describe("preview de temas reutiliza el componente compartido", () => {
  it("el paso de tema usa ThemeSelector y no inyecta CSS ni fuentes propias", () => {
    expect(picker).toContain("ThemeSelector");
    expect(picker).toContain("from \"@tucatalogo/ui\"");
    expect(picker).not.toContain("ThemeFontLoader");
    expect(picker).not.toContain("<style");
    expect(picker).not.toContain("data-theme=");
    expect(picker).not.toContain("data-color-mode=");
    expect(picker).not.toContain("renderThemePreviewCss");
  });

  it("RealStorefrontPreview es contenido sin contenedor de tema ni emisión inline", () => {
    expect(preview).not.toContain("data-theme=");
    expect(preview).not.toContain("data-color-mode=");
    expect(preview).not.toContain("<style");
    expect(preview).not.toContain("renderThemePreviewCss");
    expect(preview).toContain("aria-hidden=\"true\"");
  });

  it("la landing envuelve los previews con ThemePreview y no usa ThemeFontLoader", () => {
    expect(home).toContain("ThemePreview");
    expect(home).not.toContain("ThemeFontLoader");
    expect(home).not.toContain("theme-fonts");
  });

  it("el root no emite la hoja global de los 5 temas × 2 modos", () => {
    expect(root).not.toContain("themePreviewCss");
    expect(root).not.toContain("data-theme-preview");
    expect(root).not.toContain("renderThemeStyleTagFor");
    expect(root).toContain("renderAdminStyleTag");
  });
});
