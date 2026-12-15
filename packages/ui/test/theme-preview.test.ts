import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import {
  THEME_TOKEN_CSS_VARS,
  THEME_TOKEN_KEYS,
  ThemeNotAvailableError,
  listThemeMetadata,
  type ThemeMetadata,
} from "@tucatalogo/themes";

import { ThemePreview } from "../src/theme-preview";
import type { ThemePreviewProps } from "../src/theme-preview";
import { ThemeSelector } from "../src/theme-selector";
import type { ThemeSelectorProps } from "../src/theme-selector";

const THEMES = listThemeMetadata();

function renderPreview(props: ThemePreviewProps): string {
  return renderToStaticMarkup(createElement(ThemePreview, props));
}

function rootTag(html: string): string {
  return html.slice(0, html.indexOf(">") + 1);
}

function renderSelector(props: Partial<ThemeSelectorProps> = {}): string {
  return renderToStaticMarkup(
    createElement(ThemeSelector, {
      themes: THEMES,
      value: "rose",
      onValueChange: () => {},
      legend: "Tema del catálogo",
      description: "Elige el tema de tu tienda.",
      name: "themeId",
      id: "theme-picker",
      errorId: "theme-picker-error",
      ...props,
    }),
  );
}

describe("ThemePreview", () => {
  it("monta un contenedor aislado con el bloque completo del emisor único", () => {
    const html = renderPreview({ themeId: "rose", mode: "dark" });
    const root = rootTag(html);

    expect(root).toContain('data-theme="rose"');
    expect(root).toContain('data-color-mode="dark"');
    expect(root).toMatch(/isolation:\s*isolate|class="[^"]*isolate/);
    expect(html.indexOf("<style")).toBeGreaterThan(html.indexOf(">"));

    expect(html).toContain('[data-theme="rose"][data-color-mode="dark"] {');
    for (const key of THEME_TOKEN_KEYS) {
      expect(html, key).toContain(`${THEME_TOKEN_CSS_VARS[key]}:`);
    }
    expect(html).toContain("--hero-overlay:");
    expect(html).toContain("--font-mono:");

    // Solo las fuentes del tema de este preview, no la hoja global de los 5.
    expect(html).toContain('font-family: "Fraunces"');
    expect(html).toContain('font-family: "Overpass"');
    expect(html).toContain('font-family: "Azeret Mono"');
    expect(html).not.toContain("Playfair");
    expect(html).not.toContain("nude-studio");
  });

  it("es claro por defecto y se marca como decorativo si no tiene nombre accesible", () => {
    const html = renderPreview({ themeId: "nude-studio" });
    const root = rootTag(html);

    expect(root).toContain('data-theme="nude-studio"');
    expect(root).toContain('data-color-mode="light"');
    expect(root).toContain('aria-hidden="true"');
    expect(html).toContain('[data-theme="nude-studio"] {');
    expect(html).not.toContain('[data-theme="rose"]');
  });

  it("acepta un nombre accesible explícito en lugar de ocultarse", () => {
    const html = renderPreview({
      themeId: "velvet-noir",
      mode: "dark",
      ariaLabel: "Vista previa de Velvet Noir",
    });
    const root = rootTag(html);

    expect(root).toContain('aria-label="Vista previa de Velvet Noir"');
    expect(root).not.toContain('aria-hidden="true"');
  });

  it("no cae a un tema por defecto", () => {
    expect(() => renderPreview({ themeId: "no-existe" })).toThrow(
      ThemeNotAvailableError,
    );
  });
});

describe("ThemeSelector", () => {
  it("usa un fieldset con legend y radios nativos para los temas", () => {
    const html = renderSelector();

    expect(html).toContain("<fieldset");
    expect(html).toContain("<legend");
    expect(html).toContain("Tema del catálogo");
    expect(html).toContain("Elige el tema de tu tienda.");
    expect(html.match(/type="radio"/g)).toHaveLength(THEMES.length);
    expect(html.match(/name="themeId"/g)).toHaveLength(THEMES.length);
    expect(html.match(/checked=""/g)).toHaveLength(1);
    for (const theme of THEMES) {
      expect(html).toContain(`value="${theme.id}"`);
    }
  });

  it("aísla cada preview y emite solo el bloque de su tema", () => {
    const html = renderSelector();

    expect(html.match(/isolation:\s*isolate|class="[^"]*isolate/g)!.length).toBeGreaterThanOrEqual(
      THEMES.length,
    );
    for (const theme of THEMES) {
      expect(html).toContain(`data-theme="${theme.id}"`);
      const selector = `[data-theme="${theme.id}"] {`;
      expect(html.split(selector)).toHaveLength(2);
    }
    // No hay una hoja global con los 5 temas × 2 modos.
    expect(html).not.toContain("data-theme-preview");
  });

  it("la tarjeta seleccionada es identificable sin color y muestra el error", () => {
    const html = renderSelector({ error: "Elige un tema válido." });

    expect(html).toContain("Elegido");
    expect(html).toContain("Elige un tema válido.");
    expect(html).toContain('aria-describedby="theme-picker-error"');
    expect(html).toContain('id="theme-picker-error"');
    expect(html).toContain("themeId");
  });

  it("permite modo por tema y un preview personalizado reutilizable", () => {
    const html = renderSelector({
      previewMode: (theme: ThemeMetadata) =>
        theme.id === "rose" ? "dark" : "light",
      renderPreview: (theme: ThemeMetadata): ReactNode =>
        createElement("span", null, `preview-${theme.id}`),
    });

    expect(html).toContain("preview-rose");
    expect(html).toContain("preview-nude-studio");
    expect(html).toContain('[data-theme="rose"][data-color-mode="dark"] {');
    expect(html).toMatch(/data-theme="rose" data-color-mode="dark"/);
  });
});
