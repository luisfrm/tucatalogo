import { describe, expect, it } from "vitest";

import { contrastRatio, InvalidColorError } from "../src/color";
import { THEME_FONTS, themeFontFiles, themePreloadLinks } from "../src/fonts";
import { THEME_IDS } from "../src/ids";
import { emitThemeCss, themeExtraVars } from "../src/injector";
import { adminTheme } from "../src/themes/admin";
import { defineTheme } from "../src/themes/define-theme";
import {
  getTheme,
  listImplementedThemes,
  resolveThemeTokens,
  themeMetadata,
} from "../src/themes/index";
import { THEME_EXTRA_VAR_KEYS, THEME_TOKEN_KEYS } from "../src/tokens";
import { ThemeNotAvailableError } from "../src/types";
import {
  CONTRAST_RULES,
  EXTRA_SURFACE_CONTRAST_RULES,
  HOME_GRADIENT_RULES,
  gradientHexStops,
} from "./contrast-rules";

/** Exact mapping of Velvet Noir mockups to the 21 color tokens. */
const VELVET_LIGHT = {
  bg: "#F9F9F9",
  surface: "#FFFFFF",
  surface2: "#F3F3F3",
  text: "#1B1B1B",
  textMuted: "#474747",
  textInverse: "#F1F1F1",
  primary: "#000000",
  onPrimary: "#E2E2E2",
  primaryHover: "#3B3B3B",
  primarySubtle: "#D4D4D4",
  accent: "#3B3B3B",
  accentOn: "#E2E2E2",
  border: "#C6C6C6",
  borderStrong: "#777777",
  ring: "#000000",
  price: "#1B1B1B",
  whatsapp: "#1D6A47",
  onWhatsapp: "#FFFFFF",
  success: "#2E6F40",
  warning: "#9A5B13",
  danger: "#BA1A1A",
} as const;

const VELVET_DARK = {
  bg: "#131313",
  surface: "#0E0E0E",
  surface2: "#1B1B1B",
  text: "#E2E2E2",
  textMuted: "#C6C6C6",
  textInverse: "#303030",
  primary: "#FFFFFF",
  onPrimary: "#1B1B1B",
  primaryHover: "#D4D4D4",
  primarySubtle: "#474747",
  accent: "#E2E2E2",
  accentOn: "#1B1B1B",
  border: "#474747",
  borderStrong: "#919191",
  ring: "#FFFFFF",
  price: "#E2E2E2",
  whatsapp: "#54C98E",
  onWhatsapp: "#0B1A12",
  success: "#6FD3A0",
  warning: "#E4BE72",
  danger: "#FFB4AB",
} as const;

const MODES = ["light", "dark"] as const;

describe("Velvet Noir theme (monochrome editorial palette, fonts and radii)", () => {
  it("light mode maps all 21 color tokens from the mockup", () => {
    const light = getTheme("velvet-noir").modes.light;
    for (const [key, value] of Object.entries(VELVET_LIGHT)) {
      expect(light[key as keyof typeof VELVET_LIGHT], `light/${key}`).toBe(value);
    }
  });

  it("dark mode maps all 21 color tokens from the mockup", () => {
    const dark = getTheme("velvet-noir").modes.dark;
    for (const [key, value] of Object.entries(VELVET_DARK)) {
      expect(dark[key as keyof typeof VELVET_DARK], `dark/${key}`).toBe(value);
    }
  });

  it("emits all 31 tokens and 11 ExtraVars via themeExtraVars and emitThemeCss", () => {
    expect(THEME_TOKEN_KEYS).toHaveLength(31);
    expect(THEME_EXTRA_VAR_KEYS).toHaveLength(11);

    const lightExtra = themeExtraVars("velvet-noir", "light");
    const darkExtra = themeExtraVars("velvet-noir", "dark");

    expect(lightExtra["--color-surface-container"]).toBe("#EEEEEE");
    expect(darkExtra["--color-surface-container"]).toBe("#1F1F1F");
    expect(lightExtra["--color-surface-container-high"]).toBe("#E8E8E8");
    expect(darkExtra["--color-surface-container-high"]).toBe("#2A2A2A");

    for (const extra of [lightExtra, darkExtra]) {
      expect(Object.keys(extra).sort()).toEqual([...THEME_EXTRA_VAR_KEYS].sort());
      expect(extra["--radius-card"]).toBe("2px");
      expect(extra["--radius-button"]).toBe("9999px");
      expect(extra["--radius-input"]).toBe("2px");
      expect(extra["--radius-search"]).toBe("9999px");
      expect(extra["--font-mono"]).toBe(
        '"Spline Sans Mono", ui-monospace, SFMono-Regular, Menlo, monospace',
      );
      expect(extra["--font-heading-weight"]).toBe("600");
      expect(extra["--tracking-heading"]).toBe("-0.01em");
      expect(extra["--hero-overlay"]).toBe(
        "linear-gradient(180deg, rgb(19 19 19 / 0.12) 0%, rgb(19 19 19 / 0.72) 100%)",
      );
    }

    expect(lightExtra["--bg-home"]).toBe(
      "linear-gradient(140deg, #FAFAFA 0%, #F3F3F3 55%, #E8E8E8 100%)",
    );
    expect(darkExtra["--bg-home"]).toBe(
      "linear-gradient(140deg, #131313 0%, #1B1B1B 55%, #2A2A2A 100%)",
    );

    const lightCss = emitThemeCss("velvet-noir", "light");
    expect(lightCss).toContain('[data-theme="velvet-noir"] {');
    expect(lightCss).toContain("--color-bg: #F9F9F9;");
    expect(lightCss).toContain("--color-primary: #000000;");
    expect(lightCss).toContain("--radius-button: 9999px;");

    const darkCss = emitThemeCss("velvet-noir", "dark");
    expect(darkCss).toContain('[data-theme="velvet-noir"][data-color-mode="dark"] {');
    expect(darkCss).toContain("--color-bg: #131313;");
    expect(darkCss).toContain("--color-primary: #FFFFFF;");
    expect(darkCss).toContain("Spline Sans Mono");
  });

  it("defines shape, neutral rgb shadows and Playfair Display + Raleway tokens", () => {
    const theme = getTheme("velvet-noir");
    expect(theme.fontFamilies).toEqual({
      heading: "Playfair Display",
      body: "Raleway",
    });

    for (const mode of MODES) {
      const tokens = theme.modes[mode];
      expect(tokens.fontHeading).toContain('"Playfair Display"');
      expect(tokens.fontBody).toContain('"Raleway"');
      expect(tokens.radiusSm).toBe("0px");
      expect(tokens.radiusMd).toBe("4px");
      expect(tokens.radiusLg).toBe("8px");
      expect(tokens.radiusFull).toBe("9999px");
      expect(tokens.borderWidth).toBe("1px");
      for (const key of ["shadowSm", "shadowMd", "shadowLg"] as const) {
        expect(tokens[key]).toContain("rgb(");
        expect(tokens[key]).not.toMatch(/#[0-9a-f]{6}/i);
      }
    }
  });

  it("updates metadata to monochrome #000000 without gold references", () => {
    const theme = getTheme("velvet-noir");
    const meta = themeMetadata("velvet-noir");

    expect(theme.id).toBe("velvet-noir");
    expect(theme.name).toBe("Velvet Noir");
    expect(theme.defaultPrimaryColor).toBe("#000000");
    expect(meta.defaultPrimaryColor).toBe("#000000");
    expect(meta.defaultPreviewMode).toBe("dark");
    expect(meta.swatches[0]).toBe("#000000");
    expect(meta.fonts).toEqual({ heading: "Playfair Display", body: "Raleway" });

    expect(meta.description).not.toMatch(/\boro\b|dorad/i);
    for (const item of meta.highlights) {
      expect(item).not.toMatch(/\boro\b|dorad/i);
    }
  });

  it("registers Playfair Display, Raleway and Spline Sans Mono and removes Montserrat", () => {
    const files = themeFontFiles("velvet-noir");
    expect(files.map((font) => font.slug)).toEqual([
      "playfair-display",
      "raleway",
      "spline-sans-mono",
    ]);
    expect(files.map((font) => font.family)).toEqual([
      "Playfair Display",
      "Raleway",
      "Spline Sans Mono",
    ]);
    for (const font of files) {
      expect(font.file).toMatch(/-latin\.woff2$/);
      expect(font.license).toBe("OFL-1.1");
    }
    expect(files.find((font) => font.slug === "raleway")?.licenseFile).toBe(
      "licenses/raleway-OFL.txt",
    );
    expect(
      files.find((font) => font.slug === "spline-sans-mono")?.licenseFile,
    ).toBe("licenses/spline-sans-mono-OFL.txt");

    const preload = themePreloadLinks("velvet-noir");
    expect(preload).toContain('href="/fonts/playfair-display-latin.woff2"');
    expect(preload).toContain('href="/fonts/raleway-latin.woff2"');
    expect(preload).toContain('href="/fonts/spline-sans-mono-latin.woff2"');
    expect(preload).not.toContain("montserrat");
    expect("montserrat" in THEME_FONTS).toBe(false);
  });

  it("keeps a distinct design signature from the other 4 themes", () => {
    const signatures = listImplementedThemes().map((theme) => {
      const t = theme.modes.light;
      return [
        theme.fontSlugs.join(","),
        t.bg,
        t.primary,
        t.accent,
        t.radiusSm,
        t.radiusMd,
        t.radiusLg,
      ].join("|");
    });
    expect(new Set(signatures).size).toBe(THEME_IDS.length);
  });

  it("passes AA contrast across tokens, extra surfaces, home gradient, OKLCH and adminTheme", () => {
    for (const mode of MODES) {
      const tokens = getTheme("velvet-noir").modes[mode];
      for (const rule of CONTRAST_RULES) {
        const ratio = contrastRatio(tokens[rule.fg], tokens[rule.bg]);
        expect(ratio, `${mode}/${rule.label}`).toBeGreaterThanOrEqual(rule.min);
      }

      const extra = themeExtraVars("velvet-noir", mode);
      for (const rule of EXTRA_SURFACE_CONTRAST_RULES) {
        const ratio = contrastRatio(tokens[rule.fg], extra[rule.bgVar]!);
        expect(ratio, `${mode}/${rule.label}`).toBeGreaterThanOrEqual(rule.min);
      }

      for (const stop of gradientHexStops(extra["--bg-home"]!)) {
        for (const rule of HOME_GRADIENT_RULES) {
          const ratio = contrastRatio(tokens[rule.fg], stop);
          expect(ratio, `${mode}/${stop}/${rule.label}`).toBeGreaterThanOrEqual(
            rule.min,
          );
        }
      }

      const derived = resolveThemeTokens({
        themeId: "velvet-noir",
        mode,
        primaryColor: "#000000",
      });
      for (const rule of CONTRAST_RULES) {
        const ratio = contrastRatio(derived[rule.fg], derived[rule.bg]);
        expect(ratio, `oklch/${mode}/${rule.label}`).toBeGreaterThanOrEqual(
          rule.min,
        );
      }

      const panel = adminTheme("#000000", mode);
      for (const rule of CONTRAST_RULES) {
        const ratio = contrastRatio(panel[rule.fg], panel[rule.bg]);
        expect(ratio, `admin/${mode}/${rule.label}`).toBeGreaterThanOrEqual(
          rule.min,
        );
      }
    }
  });

  it("negative cases: rejects invalid contracts and unknown themes without fallback", () => {
    const velvet = getTheme("velvet-noir");
    const baseInput = {
      id: "velvet-noir" as const,
      name: velvet.name,
      description: velvet.description,
      defaultPrimaryColor: velvet.defaultPrimaryColor,
      defaultPreviewMode: velvet.metadata.defaultPreviewMode,
      colorProfile: velvet.colorProfile,
      fonts: velvet.fontFamilies,
      fontSlugs: velvet.fontSlugs,
      highlights: velvet.metadata.highlights,
      styleVars: velvet.styleVars,
      modes: velvet.modes,
    };

    expect(() =>
      defineTheme({
        ...baseInput,
        modes: {
          ...velvet.modes,
          light: { ...velvet.modes.light, bg: "invalid-hex" },
        },
      }),
    ).toThrow(/hex #RRGGBB/);

    expect(() =>
      defineTheme({
        ...baseInput,
        styleVars: {
          ...velvet.styleVars,
          "--unknown-key": "1px",
        } as typeof velvet.styleVars,
      }),
    ).toThrow(/ExtraVar/);

    const { "--bg-home": _omitted, ...missingExtra } = velvet.styleVars;
    expect(() =>
      defineTheme({
        ...baseInput,
        styleVars: missingExtra as typeof velvet.styleVars,
      }),
    ).toThrow(/ExtraVar/);

    expect(() => getTheme("velvet-malo")).toThrow(ThemeNotAvailableError);
    expect(() => emitThemeCss("velvet-malo", "dark")).toThrow(
      ThemeNotAvailableError,
    );
    expect(() =>
      resolveThemeTokens({
        themeId: "velvet-noir",
        mode: "light",
        primaryColor: "#GGGGGG",
      }),
    ).toThrow(InvalidColorError);
  });
});
