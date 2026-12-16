import { describe, expect, it } from "vitest";

import { contrastRatio, hexToOklch, isHexColor } from "../src/color";
import { THEME_IDS } from "../src/ids";
import { themeExtraVars } from "../src/injector";
import { CONTRAST_RULES, EXTRA_SURFACE_CONTRAST_RULES } from "./contrast-rules";
import { THEME_TOKEN_CSS_VARS, THEME_TOKEN_KEYS } from "../src/tokens";
import {
  IMPLEMENTED_THEME_IDS,
  getTheme,
  isThemeImplemented,
  listImplementedThemes,
  listThemeMetadata,
  resolveThemeTokens,
  themeMetadata,
} from "../src/themes/index";
import { ThemeNotAvailableError } from "../src/types";

const MODES = ["light", "dark"] as const;

describe("los 5 temas de tienda", () => {
  it("están todos implementados y en orden", () => {
    expect(IMPLEMENTED_THEME_IDS).toEqual([...THEME_IDS]);
    expect(listImplementedThemes()).toHaveLength(5);
    for (const id of THEME_IDS) {
      expect(isThemeImplemented(id)).toBe(true);
      expect(getTheme(id).id).toBe(id);
    }
  });

  it("Rosé es el tema por defecto con su color de marca", () => {
    expect(getTheme("rose").defaultPrimaryColor).toBe("#321F1A");
  });

  it("cada tema define los 31 tokens con valor en claro y oscuro", () => {
    for (const theme of listImplementedThemes()) {
      for (const mode of MODES) {
        const tokens = theme.modes[mode];
        for (const key of THEME_TOKEN_KEYS) {
          expect(tokens[key], `${theme.id}/${mode}/${key}`).toBeTruthy();
        }
        expect(Object.keys(tokens).sort()).toEqual([...THEME_TOKEN_KEYS].sort());
      }
    }
  });

  it("todos los tokens de color son hex válidos", () => {
    for (const theme of listImplementedThemes()) {
      for (const mode of MODES) {
        const tokens = theme.modes[mode];
        for (const key of THEME_TOKEN_KEYS) {
          if (THEME_TOKEN_CSS_VARS[key].startsWith("--color-")) {
            expect(isHexColor(tokens[key]), `${theme.id}/${mode}/${key}`).toBe(
              true,
            );
          }
        }
      }
    }
  });

  it("fontFamilies (títulos y cuerpo) declara como máximo dos familias por tema", () => {
    for (const theme of listImplementedThemes()) {
      const families = new Set([
        theme.fontFamilies.heading,
        theme.fontFamilies.body,
      ]);
      expect(families.size).toBeLessThanOrEqual(2);
      for (const mode of MODES) {
        expect(theme.modes[mode].fontHeading).toContain(
          theme.fontFamilies.heading,
        );
        expect(theme.modes[mode].fontBody).toContain(theme.fontFamilies.body);
      }
    }
  });

  it("los tokens estáticos (color por defecto) cumplen AA en los 10 pares", () => {
    for (const theme of listImplementedThemes()) {
      for (const mode of MODES) {
        const tokens = theme.modes[mode];
        for (const rule of CONTRAST_RULES) {
          const ratio = contrastRatio(tokens[rule.fg], tokens[rule.bg]);
          expect(
            ratio,
            `${theme.id}/${mode} · ${rule.label} = ${ratio}:1`,
          ).toBeGreaterThanOrEqual(rule.min);
        }
      }
    }
  });

  it("los tokens derivados (color de marca) también cumplen AA", () => {
    for (const theme of listImplementedThemes()) {
      for (const mode of MODES) {
        const tokens = resolveThemeTokens({
          themeId: theme.id,
          mode,
          primaryColor: theme.defaultPrimaryColor,
        });
        for (const rule of CONTRAST_RULES) {
          const ratio = contrastRatio(tokens[rule.fg], tokens[rule.bg]);
          expect(
            ratio,
            `${theme.id}/${mode} (${theme.defaultPrimaryColor}) · ${rule.label}`,
          ).toBeGreaterThanOrEqual(rule.min);
        }
      }
    }
  });

  it("cada tema tiene su propio sistema de diseño", () => {
    const signatures = listImplementedThemes().map((theme) => {
      const t = theme.modes.light;
      return [
        theme.fontFamilies.heading,
        theme.fontFamilies.body,
        t.radiusMd,
        t.borderWidth,
        t.shadowMd,
        t.bg,
        t.accent,
      ].join("|");
    });
    expect(new Set(signatures).size).toBe(5);
  });

  it("define las ExtraVars de superficies y radios en los 5 temas x 2 modos", () => {
    for (const theme of listImplementedThemes()) {
      for (const mode of MODES) {
        const vars = themeExtraVars(theme.id, mode);
        for (const name of [
          "--color-surface-container",
          "--color-surface-container-high",
          "--radius-input",
          "--radius-search",
        ]) {
          expect(vars[name], `${theme.id}/${mode}/${name}`).toBeTruthy();
        }
        expect(isHexColor(vars["--color-surface-container"]!), `${theme.id}/${mode}`).toBe(true);
        expect(isHexColor(vars["--color-surface-container-high"]!), `${theme.id}/${mode}`).toBe(true);
        expect(vars["--radius-input"]).toMatch(/^(\d*\.?\d+)(px|rem)$/);
        expect(vars["--radius-search"]).toMatch(/^(\d*\.?\d+)(px|rem)$/);
      }
    }
  });

  it("Rosé usa los valores exactos del mockup para superficies y radios", () => {
    const light = themeExtraVars("rose", "light");
    expect(light["--color-surface-container"]).toBe("#F4ECEB");
    expect(light["--color-surface-container-high"]).toBe("#EEE7E5");
    expect(light["--radius-input"]).toBe("8px");
    expect(light["--radius-search"]).toBe("12px");

    const dark = themeExtraVars("rose", "dark");
    expect(dark["--color-surface-container"]).toBe("#221F1E");
    expect(dark["--color-surface-container-high"]).toBe("#2C2928");
    expect(dark["--radius-input"]).toBe("8px");
    expect(dark["--radius-search"]).toBe("12px");
  });

  it("las superficies nuevas cumplen AA con texto y texto secundario en los 10 pares", () => {
    for (const theme of listImplementedThemes()) {
      for (const mode of MODES) {
        const tokens = theme.modes[mode];
        const extra = themeExtraVars(theme.id, mode);
        for (const rule of EXTRA_SURFACE_CONTRAST_RULES) {
          const background = extra[rule.bgVar];
          expect(isHexColor(background ?? ""), `${theme.id}/${mode} ${rule.bgVar}`).toBe(true);
          const ratio = contrastRatio(tokens[rule.fg], background!);
          expect(
            ratio,
            `${theme.id}/${mode} · ${rule.label} = ${ratio}:1`,
          ).toBeGreaterThanOrEqual(rule.min);
        }
      }
    }
  });

  it("las sombras y radios son valores CSS, no hex sueltos", () => {
    for (const theme of listImplementedThemes()) {
      for (const mode of MODES) {
        const t = theme.modes[mode];
        for (const key of ["shadowSm", "shadowMd", "shadowLg"] as const) {
          expect(t[key]).not.toMatch(/#[0-9a-f]{6}/i);
        }
      }
    }
  });

  it("expone metadata completa para el picker", () => {
    const metadata = listThemeMetadata();
    expect(metadata).toHaveLength(5);
    for (const entry of metadata) {
      expect(entry.id).toBe(themeMetadata(entry.id).id);
      expect(entry.name.length).toBeGreaterThan(0);
      expect(entry.description.length).toBeGreaterThan(0);
      expect(entry.swatches).toHaveLength(4);
      for (const swatch of entry.swatches) {
        expect(isHexColor(swatch)).toBe(true);
      }
      expect(entry.fonts.heading.length).toBeGreaterThan(0);
      expect(entry.fonts.body.length).toBeGreaterThan(0);
      expect(entry.availableModes).toEqual(["light", "dark"]);
      expect(entry.highlights.length).toBeGreaterThan(0);
    }
  });

  it("el color de marca del picker tiene el tono del tema", () => {
    const rose = hexToOklch(themeMetadata("rose").swatches[0]);
    const urban = hexToOklch(themeMetadata("urban-slate").swatches[0]);
    expect(Math.abs(rose.h - urban.h)).toBeGreaterThan(90);
  });

  it("no cae a un tema por defecto", () => {
    expect(() => getTheme("nude-studios")).toThrow(ThemeNotAvailableError);
    expect(isThemeImplemented("nude-studios")).toBe(false);
  });
});
