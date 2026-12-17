import { describe, expect, it } from "vitest";

import { contrastRatio, InvalidColorError, isHexColor } from "../src/color";
import { CONTRAST_RULES, EXTRA_SURFACE_CONTRAST_RULES } from "./contrast-rules";
import { THEME_TOKEN_KEYS } from "../src/tokens";
import type { ThemeTokens } from "../src/tokens";
import {
  ADMIN_EXTRA_VAR_KEYS,
  ADMIN_SURFACES,
  PANEL_BASE_ACCENT,
  adminTheme,
  commercialExtraVars,
  commercialTheme,
  consoleExtraVars,
  consoleTheme,
  resolveAdminExtraVars,
  resolveAdminTheme,
  type AdminSurface,
} from "../src/themes/admin";
import { renderAdminCss } from "../src/injector";
import { listImplementedThemes } from "../src/themes/index";

const MODES = ["light", "dark"] as const;

function expectComplete(tokens: ThemeTokens, label: string) {
  for (const key of THEME_TOKEN_KEYS) {
    expect(tokens[key], `${label}/${key}`).toBeTruthy();
  }
  expect(Object.keys(tokens).sort()).toEqual([...THEME_TOKEN_KEYS].sort());
}

describe("superficies de administración", () => {
  it("declara las tres superficies del MVP", () => {
    expect(ADMIN_SURFACES).toEqual(["panel-admin", "console", "commercial"]);
  });

  it("adminTheme define el contrato completo en claro y oscuro", () => {
    for (const mode of MODES) {
      expectComplete(adminTheme("#C09299", mode), `panel-admin/${mode}`);
    }
  });

  it("adminTheme usa el color de la tienda como acento y mantiene el texto neutro", () => {
    const rose = adminTheme("#C09299");
    const emerald = adminTheme("#0E7A5F");

    expect(rose.primary).not.toBe(emerald.primary);
    expect(rose.accent).not.toBe(emerald.accent);
    // El texto del cuerpo no es el color de marca (nunca fondo de texto).
    expect(rose.text).toBe(emerald.text);
    expect(isHexColor(rose.primary)).toBe(true);
    expect(contrastRatio(rose.onPrimary, rose.primary)).toBeGreaterThanOrEqual(
      4.5,
    );
    expect(contrastRatio(rose.text, rose.bg)).toBeGreaterThanOrEqual(4.5);
  });

  it("el panel mantiene la base neutra documentada en claro y oscuro", () => {
    const light = adminTheme("#321F1A", "light");
    expect(light.bg).toBe("#F7F7F8");
    expect(light.surface).toBe("#FFFFFF");
    expect(light.surface2).toBe("#F1F2F4");
    expect(light.text).toBe("#16181D");
    expect(light.textMuted).toBe("#5B6470");

    const dark = adminTheme("#E0BFB7", "dark");
    expect(dark.bg).toBe("#101216");
    expect(dark.surface).toBe("#16191E");
    expect(dark.surface2).toBe("#1D2127");
    expect(dark.text).toBe("#E9ECF1");
    expect(dark.textMuted).toBe("#A4ADB9");

    expect(PANEL_BASE_ACCENT).toEqual({
      light: "#3E4650",
      dark: "#C7D0DC",
    });
  });

  it("adminTheme falla con color inválido en vez de usar un neutro por defecto", () => {
    expect(() => adminTheme("")).toThrow(InvalidColorError);
    expect(() => resolveAdminTheme("panel-admin", {})).toThrow(
      InvalidColorError,
    );
    expect(() =>
      resolveAdminTheme("panel-admin", { mode: "light" }),
    ).toThrow(InvalidColorError);
  });

  it("adminTheme no hereda la tipografía decorativa del storefront", () => {
    const tokens = adminTheme("#C09299");
    expect(tokens.fontHeading).toContain("system-ui");
    expect(tokens.fontBody).toContain("system-ui");
    expect(tokens.fontHeading).not.toMatch(
      /Fraunces|Overpass|Azeret|Playfair|Raleway|Spline|Fredoka|Outfit/,
    );
  });

  it("consoleTheme comparte identidad con commercial y superficies sobrias", () => {
    for (const mode of MODES) {
      const tokens = consoleTheme(mode);
      expectComplete(tokens, `console/${mode}`);
      // Identidad compartida: misma tipografía y mismo primario.
      expect(tokens.fontHeading).toContain("Fraunces");
      expect(tokens.fontBody).toContain("Figtree");
      expect(tokens.primary).toBe(commercialTheme(mode).primary);
      expect(tokens.fontHeading).toBe(commercialTheme(mode).fontHeading);
      expect(tokens.radiusMd).toBe(commercialTheme(mode).radiusMd);
      expect(tokens.shadowMd).toBe(commercialTheme(mode).shadowMd);
      expect(contrastRatio(tokens.text, tokens.surface)).toBeGreaterThanOrEqual(
        4.5,
      );
      expect(contrastRatio(tokens.onPrimary, tokens.primary)).toBeGreaterThanOrEqual(
        4.5,
      );
    }

    // Sobriedad: el console no arrastra el mismo fondo que la landing.
    const light = consoleTheme("light");
    const commercial = commercialTheme("light");
    expect(light.bg).not.toBe(commercial.bg);
    expect(light.surface).not.toBe(commercial.surface);
    // Y sigue separado del panel del dueño (que mantiene su neutro).
    const panel = adminTheme("#C09299", "light");
    expect(light.primary).not.toBe(panel.primary);
    expect(light.fontHeading).not.toBe(panel.fontHeading);
  });

  it("commercialTheme usa el CTA cereza con texto blanco", () => {
    const light = commercialTheme("light");
    expectComplete(light, "commercial/light");
    expect(light.primary).toBe("#A40040");
    expect(light.onPrimary).toBe("#FFFFFF");
    expect(light.accent).toBe("#A4530E");
    expect(contrastRatio(light.onPrimary, light.primary)).toBeGreaterThanOrEqual(
      4.5,
    );
    expect(contrastRatio(light.accentOn, light.accent)).toBeGreaterThanOrEqual(
      4.5,
    );
    // El primario como texto tiene que ser holgado, no solo AA.
    expect(contrastRatio(light.primary, light.surface)).toBeGreaterThanOrEqual(7);
    // El acento también sirve como texto en las tres superficies del modo claro
    // (peor caso `surface2`: 4.66:1).
    expect(contrastRatio(light.accent, light.bg)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(light.accent, light.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(light.accent, light.surface2)).toBeGreaterThanOrEqual(4.5);
    expectComplete(commercialTheme("dark"), "commercial/dark");
  });

  it("los tokens extra son aditivos y solo los exponen las superficies de marca", () => {
    const commercial = commercialExtraVars("light");
    const consoleVars = consoleExtraVars("light");
    expect(commercial["--font-display"]).toContain("Fraunces");
    expect(commercial["--gradient-hero"]).toMatch(/^linear-gradient\(/);
    expect(commercial["--gradient-cta"]).toMatch(/^linear-gradient\(/);
    expect(consoleVars["--gradient-header"]).toMatch(/^linear-gradient\(/);
    // No son parte del contrato de 31 claves.
    for (const name of Object.keys(commercial)) {
      expect(THEME_TOKEN_KEYS).not.toContain(name);
    }
    // Y no mutan el estado global del módulo.
    const copy = commercialExtraVars("light");
    copy["--font-display"] = "mutado";
    expect(commercialExtraVars("light")["--font-display"]).toContain("Fraunces");
  });

  it("resolveAdminTheme enruta las tres superficies y el modo", () => {
    expect(resolveAdminTheme("console")).toEqual(consoleTheme("light"));
    expect(resolveAdminTheme("commercial", { mode: "dark" })).toEqual(
      commercialTheme("dark"),
    );
    expect(
      resolveAdminTheme("panel-admin", { primaryColor: "#3F5568", mode: "dark" }),
    ).toEqual(adminTheme("#3F5568", "dark"));
  });

  it("todas las superficies admin cumplen la lista canónica de contraste AA y ExtraVars", () => {
    const cases: Array<[string, AdminSurface, typeof MODES[number], ThemeTokens]> = [];
    for (const mode of MODES) {
      cases.push([
        `panel-admin/base-neutra/${mode}`,
        "panel-admin",
        mode,
        adminTheme(PANEL_BASE_ACCENT[mode], mode),
      ]);
      for (const theme of listImplementedThemes()) {
        // Semilla del panel por modo (apps/web, `buildAdminThemeCss`):
        // claro = defaultPrimaryColor; oscuro = primario oscuro del tema.
        const seed =
          mode === "dark" ? theme.modes.dark.primary : theme.defaultPrimaryColor;
        cases.push([
          `panel-admin/${theme.id}/${mode}`,
          "panel-admin",
          mode,
          adminTheme(seed, mode),
        ]);
      }
      cases.push([`console/${mode}`, "console", mode, consoleTheme(mode)]);
      cases.push([`commercial/${mode}`, "commercial", mode, commercialTheme(mode)]);
    }

    for (const [label, surface, mode, tokens] of cases) {
      for (const rule of CONTRAST_RULES) {
        const ratio = contrastRatio(tokens[rule.fg], tokens[rule.bg]);
        expect(
          ratio,
          `${label} · ${rule.label} (${rule.fg} sobre ${rule.bg}) = ${ratio}:1`,
        ).toBeGreaterThanOrEqual(rule.min);
      }

      const extra = resolveAdminExtraVars(surface, mode);
      for (const rule of EXTRA_SURFACE_CONTRAST_RULES) {
        const background = extra[rule.bgVar];
        expect(isHexColor(background ?? ""), `${label} ${rule.bgVar}`).toBe(true);
        const ratio = contrastRatio(tokens[rule.fg], background!);
        expect(
          ratio,
          `${label} · ${rule.label} (${rule.fg} sobre ${rule.bgVar}) = ${ratio}:1`,
        ).toBeGreaterThanOrEqual(rule.min);
      }
    }
  });

  it("adminTheme en oscuro con la semilla oscura del tema da primario claro y AA", () => {
    for (const theme of listImplementedThemes()) {
      const tokens = adminTheme(theme.modes.dark.primary, "dark");
      expect(["#FFFFFF", "#0F0D0E"], `${theme.id}/onPrimary`).toContain(
        tokens.onPrimary,
      );
      expect(
        contrastRatio(tokens.onPrimary, tokens.primary),
        `${theme.id}/onPrimary-primary`,
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrastRatio(tokens.onPrimary, tokens.primaryHover),
        `${theme.id}/onPrimary-hover`,
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrastRatio(tokens.primary, tokens.surface),
        `${theme.id}/primary-surface`,
      ).toBeGreaterThanOrEqual(3);
      expect(
        contrastRatio(tokens.primary, tokens.bg),
        `${theme.id}/primary-bg`,
      ).toBeGreaterThanOrEqual(3);
    }

    const velvet = adminTheme("#FFFFFF", "dark");
    expect(velvet.primary).toBe("#ffffff");
    expect(velvet.onPrimary).toBe("#0F0D0E");
    expect(contrastRatio(velvet.onPrimary, velvet.primary)).toBeGreaterThanOrEqual(
      4.5,
    );
    // Antes (semilla clara #000000) el primario quedaba gris medio.
    expect(adminTheme("#000000", "dark").primary).toBe("#868686");
  });

  it("renderAdminCss emite ExtraVars explícitas en todas las superficies y modos", () => {
    expect(ADMIN_EXTRA_VAR_KEYS).toEqual([
      "--font-mono",
      "--radius-card",
      "--radius-button",
      "--radius-input",
      "--radius-search",
      "--color-surface-container",
      "--color-surface-container-high",
      "--font-heading-weight",
      "--tracking-heading",
    ]);

    for (const mode of MODES) {
      const panelCases = [PANEL_BASE_ACCENT[mode], ...listImplementedThemes().map((t) => t.defaultPrimaryColor)];
      for (const primaryColor of panelCases) {
        const css = renderAdminCss({ surface: "panel-admin", mode, primaryColor });
        for (const key of ADMIN_EXTRA_VAR_KEYS) {
          expect(css, `panel-admin/${mode}/${key}`).toContain(`  ${key}: `);
        }
      }

      for (const surface of ["console", "commercial"] as const) {
        const css = renderAdminCss({ surface, mode });
        for (const key of ADMIN_EXTRA_VAR_KEYS) {
          expect(css, `${surface}/${mode}/${key}`).toContain(`  ${key}: `);
        }
      }
    }

    const panelDark = renderAdminCss({
      surface: "panel-admin",
      mode: "dark",
      primaryColor: PANEL_BASE_ACCENT.dark,
    });
    const panelDarkVars = resolveAdminExtraVars("panel-admin", "dark");
    const panelLightVars = resolveAdminExtraVars("panel-admin", "light");
    expect(panelDark).not.toContain("oklch(95.5%");
    expect(panelDark).not.toContain("oklch(94%");
    expect(panelDarkVars["--color-surface-container"]).not.toBe(
      panelLightVars["--color-surface-container"],
    );
    expect(panelDarkVars["--color-surface-container-high"]).not.toBe(
      panelLightVars["--color-surface-container-high"],
    );
  });
});
