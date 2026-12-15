import { describe, expect, it } from "vitest";

import {
  buildAdminThemeCss,
  buildStorefrontThemeHead,
} from "../app/lib/theme-head";

describe("injector SSR del tema", () => {
  it("emite los tokens del tema y del modo elegido", () => {
    const head = buildStorefrontThemeHead({
      themeId: "rose",
      mode: "dark",
    });

    expect(head.themeId).toBe("rose");
    expect(head.mode).toBe("dark");
    expect(head.css).toContain('[data-theme="rose"][data-color-mode="dark"]');
    expect(head.css).toContain("color-scheme: dark");
    expect(head.css).toContain("--color-primary:");
    expect(head.css).toContain("--font-heading:");
  });

  it("solo emite y precarga las fuentes del tema activo", () => {
    const head = buildStorefrontThemeHead({
      themeId: "rose",
      mode: "light",
    });

    expect(head.fontFaceCss).toContain('font-family: "Fraunces"');
    expect(head.fontFaceCss).toContain('font-family: "Figtree"');
    expect(head.fontFaceCss).not.toContain("Playfair");
    expect(head.preloadHrefs).toEqual([
      "/fonts/fraunces-latin.woff2",
      "/fonts/figtree-latin.woff2",
    ]);
  });

  it("usa el color del tema, sin color customizable de tienda", () => {
    const light = buildStorefrontThemeHead({ themeId: "rose", mode: "light" });
    const dark = buildStorefrontThemeHead({ themeId: "rose", mode: "dark" });

    expect(light.css).toContain('[data-theme="rose"]');
    expect(light.css).toContain("--color-primary:");
    expect(light.css).not.toBe(dark.css);
  });

  it("no cae a un tema por defecto", () => {
    expect(() => buildStorefrontThemeHead({ themeId: "no-existe", mode: "light" })).toThrow();
  });

  it("el panel-admin usa la superficie neutra con acento y sin fuentes decorativas", () => {
    const css = buildAdminThemeCss({ mode: "light" });

    expect(css).toContain('[data-surface="panel-admin"]');
    expect(css).toContain("--color-primary:");
    expect(css).not.toContain("Fraunces");
    expect(css).not.toContain("Figtree");
  });

  it("el panel-admin usa la base neutra del surface en claro y oscuro", () => {
    expect(buildAdminThemeCss({ mode: "light" })).not.toBe(
      buildAdminThemeCss({ mode: "dark" }),
    );
  });
});
