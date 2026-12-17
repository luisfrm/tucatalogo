import { describe, expect, it } from "vitest";

import { InvalidColorError } from "../src/color";
import { themeFontFiles } from "../src/fonts";
import { THEME_IDS } from "../src/ids";
import { getTheme, resolveThemeTokens, themeMetadata } from "../src/themes/index";
import { ThemeNotAvailableError } from "../src/types";

/** Mapeo exacto del layout vitrina a los 21 tokens de color de Rosé. */
const ROSE_LIGHT = {
  bg: "#FFF8F6",
  surface: "#FFFFFF",
  surface2: "#F9F2F0",
  text: "#1E1B1A",
  textMuted: "#4F4441",
  textInverse: "#F7EFED",
  primary: "#321F1A",
  onPrimary: "#FFFFFF",
  primaryHover: "#4A342E",
  primarySubtle: "#FFDBCA",
  accent: "#7F543C",
  accentOn: "#FFFFFF",
  border: "#D3C3BF",
  borderStrong: "#817471",
  ring: "#321F1A",
  price: "#1E1B1A",
  whatsapp: "#2E6F40",
  onWhatsapp: "#FFFFFF",
  success: "#2E6F40",
  warning: "#9A5B13",
  danger: "#BA1A1A",
} as const;

const ROSE_DARK = {
  bg: "#151312",
  surface: "#100E0D",
  surface2: "#1E1B1A",
  text: "#E8E1DF",
  textMuted: "#D3C3BF",
  textInverse: "#33302F",
  primary: "#E0BFB7",
  onPrimary: "#402B26",
  primaryHover: "#F7EFED",
  primarySubtle: "#4A342E",
  accent: "#F3BA9D",
  accentOn: "#4A2813",
  border: "#4F4441",
  borderStrong: "#9C8E8A",
  ring: "#E0BFB7",
  price: "#E8E1DF",
  whatsapp: "#4FD39B",
  onWhatsapp: "#0B1F16",
  success: "#4FD39B",
  warning: "#E8BE6B",
  danger: "#FFB4AB",
} as const;

const SYSTEM_MONO = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";

describe("tema Rosé (paleta y tipografía del layout vitrina)", () => {
  it("modo claro: mapea los 21 tokens de color del layout", () => {
    const light = getTheme("rose").modes.light;
    for (const [key, value] of Object.entries(ROSE_LIGHT)) {
      expect(light[key as keyof typeof ROSE_LIGHT], `light/${key}`).toBe(value);
    }
  });

  it("modo oscuro: mapea los 21 tokens de color del layout", () => {
    const dark = getTheme("rose").modes.dark;
    for (const [key, value] of Object.entries(ROSE_DARK)) {
      expect(dark[key as keyof typeof ROSE_DARK], `dark/${key}`).toBe(value);
    }
  });

  it("identidad: base #321F1A y metadata actualizada", () => {
    const theme = getTheme("rose");
    expect(theme.id).toBe("rose");
    expect(theme.name).toBe("Rosé");
    expect(theme.defaultPrimaryColor).toBe("#321F1A");
    expect(themeMetadata("rose").defaultPrimaryColor).toBe("#321F1A");
    expect(themeMetadata("rose").swatches[0]).toBe("#321F1A");
    expect(themeMetadata("rose").fonts).toEqual({
      heading: "Fraunces",
      body: "Overpass",
    });
  });

  it("tipografía, radios y styleVars del layout", () => {
    const theme = getTheme("rose");
    expect(theme.fontFamilies).toEqual({ heading: "Fraunces", body: "Overpass" });
    for (const mode of ["light", "dark"] as const) {
      const tokens = theme.modes[mode];
      expect(tokens.fontHeading).toBe(
        '"Fraunces", ui-serif, Georgia, "Times New Roman", serif',
      );
      expect(tokens.fontBody).toBe(
        '"Overpass", ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif',
      );
      expect(tokens.radiusSm).toBe("4px");
      expect(tokens.radiusMd).toBe("12px");
      expect(tokens.radiusLg).toBe("16px");
      expect(tokens.radiusFull).toBe("9999px");
      expect(tokens.borderWidth).toBe("1px");
      for (const key of ["shadowSm", "shadowMd", "shadowLg"] as const) {
        expect(tokens[key]).toContain("rgb(");
        expect(tokens[key]).not.toMatch(/#[0-9a-f]{6}/i);
      }
    }
    expect(theme.modes.light.shadowSm).toContain("rgb(50 31 26");
    expect(theme.modes.dark.shadowSm).toContain("rgb(0 0 0");
    expect(theme.styleVars["--radius-card"]).toBe("8px");
    expect(theme.styleVars["--radius-button"]).toBe("9999px");
    expect(theme.styleVars["--font-heading-weight"]).toBe("600");
    expect(theme.styleVars["--tracking-heading"]).toBe("-0.02em");
    expect(theme.styleVars["--font-mono"]).toBe(
      '"Azeret Mono", ui-monospace, SFMono-Regular, Menlo, monospace',
    );
  });

  it("los otros 3 temas mantienen su stack mono de sistema y ninguno distinto de Rosé carga Azeret Mono ni Overpass", () => {
    for (const id of THEME_IDS) {
      const theme = getTheme(id);
      if (id === "rose") continue;
      if (id !== "velvet-noir") {
        expect(theme.styleVars["--font-mono"], id).toBe(SYSTEM_MONO);
      }
      const slugs = themeFontFiles(id).map((font) => font.slug);
      expect(slugs, id).not.toContain("azeret-mono");
      expect(slugs, id).not.toContain("overpass");
    }
  });

  it("themeFontFiles('rose') devuelve Fraunces, Overpass y Azeret Mono", () => {
    const files = themeFontFiles("rose");
    expect(files.map((font) => font.slug)).toEqual([
      "fraunces",
      "overpass",
      "azeret-mono",
    ]);
    expect(files.map((font) => font.family)).toEqual([
      "Fraunces",
      "Overpass",
      "Azeret Mono",
    ]);
    for (const font of files) {
      expect(font.file).toMatch(/-latin\.woff2$/);
      expect(font.license).toBe("OFL-1.1");
    }
    expect(files.find((font) => font.slug === "overpass")?.licenseFile).toBe(
      "licenses/overpass-OFL.txt",
    );
    expect(files.find((font) => font.slug === "azeret-mono")?.licenseFile).toBe(
      "licenses/azeret-mono-OFL.txt",
    );
  });

  it("los tokens derivados con #321F1A resuelven sin romper (motor OKLCH)", () => {
    for (const mode of ["light", "dark"] as const) {
      const tokens = resolveThemeTokens({
        themeId: "rose",
        mode,
        primaryColor: getTheme("rose").defaultPrimaryColor,
      });
      expect(tokens.primary).toMatch(/^#[0-9a-f]{6}$/i);
      expect(tokens.accent).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });

  it("casos negativos: tema y color inválidos siguen lanzando", () => {
    expect(() => getTheme("rose-malo")).toThrow(ThemeNotAvailableError);
    expect(() =>
      resolveThemeTokens({ themeId: "rose", mode: "light", primaryColor: "#GGGGGG" }),
    ).toThrow(InvalidColorError);
  });
});
