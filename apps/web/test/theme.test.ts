import { describe, expect, it } from "vitest";

import {
  buildAdminThemeCss,
  buildStorefrontThemeHead,
} from "../app/lib/theme-head";

describe("injector SSR del tema", () => {
  it("emite los tokens estáticos del tema y del modo elegido", () => {
    const light = buildStorefrontThemeHead({ themeId: "rose", mode: "light" });
    expect(light.themeId).toBe("rose");
    expect(light.mode).toBe("light");
    expect(light.css).toContain('[data-theme="rose"]');
    expect(light.css).toContain("--color-primary: #321F1A;");
    expect(light.css).toContain("--color-bg: #FFF8F6;");
    expect(light.css).toContain("--color-accent: #7F543C;");

    const dark = buildStorefrontThemeHead({ themeId: "rose", mode: "dark" });
    expect(dark.css).toContain('[data-theme="rose"][data-color-mode="dark"]');
    expect(dark.css).toContain("color-scheme: dark");
    expect(dark.css).toContain("--color-primary: #E0BFB7;");
    expect(dark.css).toContain("--color-bg: #151312;");
    expect(dark.css).toContain("--color-accent: #F3BA9D;");
    expect(light.css).not.toBe(dark.css);
  });

  it("solo emite y precarga las fuentes del tema activo", () => {
    const head = buildStorefrontThemeHead({ themeId: "rose", mode: "light" });

    expect(head.fontFaceCss).toContain('font-family: "Fraunces"');
    expect(head.fontFaceCss).toContain('font-family: "Overpass"');
    expect(head.fontFaceCss).toContain('font-family: "Azeret Mono"');
    expect(head.fontFaceCss).not.toContain("Playfair");
    expect(head.fontFaceCss).not.toContain("Figtree");
    expect(head.preloadHrefs).toEqual([
      "/fonts/fraunces-latin.woff2",
      "/fonts/overpass-latin.woff2",
      "/fonts/azeret-mono-latin.woff2",
    ]);
  });

  it("ignora el primaryColor legado: el color lo define el tema", () => {
    const legacy = {
      themeId: "rose",
      mode: "light" as const,
      primaryColor: "#C09299",
    };
    const withLegacy = buildStorefrontThemeHead(legacy);
    const plain = buildStorefrontThemeHead({ themeId: "rose", mode: "light" });

    expect(withLegacy.css).toBe(plain.css);
    expect(withLegacy.css).toContain("--color-primary: #321F1A;");
    expect(withLegacy.css).not.toContain("#c09299");
  });

  it("no cae a un tema por defecto", () => {
    expect(() => buildStorefrontThemeHead({ themeId: "no-existe", mode: "light" })).toThrow();
  });

  it("el panel-admin usa la superficie neutra con el primario del tema y sin fuentes decorativas", () => {
    const rose = buildAdminThemeCss({ themeId: "rose", mode: "light" });
    const nude = buildAdminThemeCss({ themeId: "nude-studio", mode: "light" });

    expect(rose).toContain('[data-surface="panel-admin"]');
    expect(rose).toContain("--color-primary:");
    expect(rose).not.toContain("Fraunces");
    expect(rose).not.toContain("Figtree");
    expect(rose).not.toBe(nude);
  });

  it("el panel-admin sin tienda resoluble mantiene la base neutra explícita", () => {
    const light = buildAdminThemeCss({ themeId: null, mode: "light" });
    const dark = buildAdminThemeCss({ themeId: null, mode: "dark" });
    expect(light).toContain('[data-surface="panel-admin"]');
    expect(light).toContain("--color-primary:");
    expect(light).not.toBe(dark);
  });

  it("el panel-admin no cae a un tema por defecto", () => {
    expect(() => buildAdminThemeCss({ themeId: "no-existe", mode: "light" })).toThrow();
  });
});
