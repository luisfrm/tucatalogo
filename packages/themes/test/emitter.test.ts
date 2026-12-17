import { describe, expect, it } from "vitest";

import {
  emitThemeCss,
  extraVarsToCss,
  renderThemePreviewCss,
  renderThemeBootstrap,
  themeExtraVars,
  themeSelector,
} from "../src/injector";
import { THEME_TOKEN_CSS_VARS, THEME_TOKEN_KEYS } from "../src/tokens";
import { defineTheme } from "../src/themes/define-theme";
import { getTheme, listImplementedThemes } from "../src/themes/index";
import { ThemeNotAvailableError } from "../src/types";

const MODES = ["light", "dark"] as const;

describe("emisor único por tema", () => {
  it("emite los 31 tokens + todas las ExtraVars de cada tema y modo", () => {
    for (const theme of listImplementedThemes()) {
      for (const mode of MODES) {
        const css = emitThemeCss(theme.id, mode);
        const selector = themeSelector(theme.id, mode);

        expect(css.startsWith(`${selector} {\n`)).toBe(true);
        expect(css).toContain(`color-scheme: ${mode};`);
        for (const key of THEME_TOKEN_KEYS) {
          expect(css, `${theme.id}/${mode}/${key}`).toContain(
            `${THEME_TOKEN_CSS_VARS[key]}: ${theme.modes[mode][key]};`,
          );
        }
        for (const [name, value] of Object.entries(themeExtraVars(theme.id, mode))) {
          expect(name, `${theme.id}/${mode}`).toMatch(/^--[a-z0-9-]+$/);
          expect(value, `${theme.id}/${mode}/${name}`).not.toMatch(/[<>;{}]/);
          expect(css, `${theme.id}/${mode}/${name}`).toContain(
            `  ${name}: ${value};`,
          );
        }
      }
    }
  });

  it("claro usa el selector de atributo y oscuro añade data-color-mode", () => {
    expect(emitThemeCss("rose", "light")).toContain('[data-theme="rose"] {');
    expect(emitThemeCss("rose", "dark")).toContain(
      '[data-theme="rose"][data-color-mode="dark"] {',
    );
    expect(emitThemeCss("rose", "dark")).toContain("--color-primary: #E0BFB7;");
  });

  it("sin tema válido lanza ThemeNotAvailableError (sin fallback)", () => {
    expect(() => emitThemeCss("no-existe", "light")).toThrow(
      ThemeNotAvailableError,
    );
    expect(() => renderThemePreviewCss({ themeId: "no-existe" })).toThrow(
      ThemeNotAvailableError,
    );
  });

  it("el bloque del tema incluye las ExtraVars del tema (aditivas al contrato)", () => {
    const rose = emitThemeCss("rose", "light");
    expect(rose).toContain("--font-mono:");
    expect(rose).toContain("--radius-card: 8px;");
    expect(rose).toContain("--radius-button: 9999px;");
    expect(rose).toContain("--radius-input: 8px;");
    expect(rose).toContain("--radius-search: 12px;");
    expect(rose).toContain("--color-surface-container: #F4ECEB;");
    expect(rose).toContain("--color-surface-container-high: #EEE7E5;");
    expect(rose).toContain("--font-heading-weight: 600;");
    expect(rose).toContain("--tracking-heading: -0.02em;");
    expect(rose).toContain("--hero-overlay:");
    for (const name of Object.keys(getTheme("rose").styleVars)) {
      expect(THEME_TOKEN_KEYS).not.toContain(name);
    }
  });

  it("el preview emite solo las fuentes y variables de su tema/modo", () => {
    const css = renderThemePreviewCss({ themeId: "rose", mode: "dark" });
    expect(css).toContain('font-family: "Fraunces"');
    expect(css).toContain('font-family: "Overpass"');
    expect(css).toContain('font-family: "Azeret Mono"');
    expect(css).not.toContain("Playfair");
    expect(css).not.toContain("Figtree");
    expect(css).toContain('[data-theme="rose"][data-color-mode="dark"] {');
    expect(css).not.toContain('[data-theme="nude-studio"]');
    expect(css).not.toContain('<style');
  });

  it("el head del storefront sigue recibiendo variables y fuentes antes del pintado", () => {
    const boot = renderThemeBootstrap({ themeId: "rose", mode: "light" });
    expect(boot.styleTag).toContain('<style>');
    expect(boot.styleTag).toContain("--color-bg: #FFF8F6;");
    expect(boot.htmlAttributes).toBe(
      'data-theme="rose" data-color-mode="light"',
    );
    expect(boot.preloadLinks).toContain("fraunces-latin.woff2");
  });

  it("rechaza ExtraVars con caracteres inseguros y defineTheme valida styleVars", () => {
    expect(() =>
      extraVarsToCss({ "--hero-overlay": "red;} body{display:none" }),
    ).toThrow(/no permitidos/);
    expect(() => extraVarsToCss({ "--hero-overlay": "<script>" })).toThrow(
      /no permitidos/,
    );
    expect(() => extraVarsToCss({ "--hero-overlay": "red;background:url(x)" })).toThrow(
      /no permitidos/,
    );

    const rose = getTheme("rose");
    expect(() =>
      defineTheme({
        id: "rose",
        name: rose.name,
        description: rose.description,
        defaultPrimaryColor: rose.defaultPrimaryColor,
        colorProfile: rose.colorProfile,
        fonts: rose.fontFamilies,
        fontSlugs: rose.fontSlugs,
        highlights: rose.metadata.highlights,
        styleVars: {
          ...rose.styleVars,
          "--hero-overlay": "red;} body{display:none",
        },
        modes: rose.modes,
      }),
    ).toThrow(/no permitidos/);
  });
});
