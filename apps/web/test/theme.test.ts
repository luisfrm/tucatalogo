import { describe, expect, it } from "vitest";

import {
  PANEL_BASE_ACCENT,
  contrastRatio,
  getTheme,
  listImplementedThemes,
  renderAdminCss,
} from "@tucatalogo/themes";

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

  it("emite el gradiente --bg-home del tema en claro y oscuro sin FOUC", () => {
    const light = buildStorefrontThemeHead({ themeId: "rose", mode: "light" });
    const dark = buildStorefrontThemeHead({ themeId: "rose", mode: "dark" });

    expect(light.css).toContain("--bg-home: linear-gradient(");
    expect(dark.css).toContain("--bg-home: linear-gradient(");
    expect(light.css).not.toContain("--bg-home: linear-gradient(160deg, #151312");
    expect(dark.css).toContain("--bg-home: linear-gradient(160deg, #151312");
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
    const login = buildAdminThemeCss({ themeId: null, mode: "light" });
    const loginDark = buildAdminThemeCss({ themeId: null, mode: "dark" });
    expect(login).toContain('[data-surface="panel-admin"]');
    expect(login).toContain("--color-primary:");
    expect(login).toContain("--color-bg: #F7F7F8;");
    expect(login).toContain("--color-surface: #FFFFFF;");
    expect(login).toContain("--color-text: #16181D;");
    expect(loginDark).toContain(
      '[data-surface="panel-admin"][data-color-mode="dark"]',
    );
    expect(loginDark).toContain("--color-bg: #101216;");
    expect(loginDark).not.toBe(login);
  });

  it("panel-admin usa la misma base neutra en claro y oscuro para todas sus rutas", () => {
    const light = buildAdminThemeCss({ themeId: "rose", mode: "light" });
    expect(light).toContain('[data-surface="panel-admin"]');
    expect(light).toContain("--color-bg: #F7F7F8;");
    expect(light).toContain("--color-surface: #FFFFFF;");
    expect(light).toContain("--color-surface-2: #F1F2F4;");
    expect(light).toContain("--color-text: #16181D;");
    expect(light).toContain("--color-text-muted: #5B6470;");

    const dark = buildAdminThemeCss({ themeId: "rose", mode: "dark" });
    expect(dark).toContain(
      '[data-surface="panel-admin"][data-color-mode="dark"]',
    );
    expect(dark).toContain("--color-bg: #101216;");
    expect(dark).toContain("--color-surface: #16191E;");
    expect(dark).toContain("--color-text: #E9ECF1;");
    expect(dark).toContain("--color-text-muted: #A4ADB9;");

    // El acento es el primario del tema de la tienda, no un color de tienda
    // editable ni la tipografía decorativa del storefront.
    expect(light).not.toContain("Fraunces");
    expect(light).not.toContain("Overpass");
    expect(light).not.toContain("Azeret Mono");
    expect(dark).not.toContain("Fraunces");
    expect(light).not.toContain("[data-theme=");
  });

  it("el panel-admin no cae a un tema por defecto", () => {
    expect(() => buildAdminThemeCss({ themeId: "no-existe", mode: "light" })).toThrow();
  });

  it("el panel-admin en oscuro con tienda deriva el acento del primario oscuro del tema", () => {
    for (const theme of listImplementedThemes()) {
      const dark = buildAdminThemeCss({ themeId: theme.id, mode: "dark" });
      const expected = renderAdminCss({
        surface: "panel-admin",
        mode: "dark",
        primaryColor: theme.modes.dark.primary,
      });
      expect(dark, `${theme.id}/dark`).toBe(expected);

      const fromLightSeed = renderAdminCss({
        surface: "panel-admin",
        mode: "dark",
        primaryColor: theme.defaultPrimaryColor,
      });
      expect(dark, `${theme.id}/dark vs semilla clara`).not.toBe(fromLightSeed);
    }

    // Velvet Noir: el primario oscuro del tema es #FFFFFF; el botón «Crear
    // producto» (`bg-[var(--color-primary)]`) se ve claro, no gris.
    const velvet = buildAdminThemeCss({ themeId: "velvet-noir", mode: "dark" });
    expect(velvet).toContain("--color-primary: #ffffff;");
    expect(velvet).toContain("--color-on-primary: #0F0D0E;");
    expect(velvet).not.toContain("--color-primary: #868686;");
    expect(contrastRatio("#0F0D0E", "#ffffff")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#ffffff", "#16191E")).toBeGreaterThanOrEqual(4.5);
  });

  it("el panel-admin en claro con tienda mantiene la semilla clara y los tokens de hoy", () => {
    for (const theme of listImplementedThemes()) {
      const light = buildAdminThemeCss({ themeId: theme.id, mode: "light" });
      const expected = renderAdminCss({
        surface: "panel-admin",
        mode: "light",
        primaryColor: theme.defaultPrimaryColor,
      });
      expect(light, `${theme.id}/light`).toBe(expected);
    }

    expect(buildAdminThemeCss({ themeId: "velvet-noir", mode: "light" })).toContain(
      "--color-primary: #000000;",
    );
    expect(buildAdminThemeCss({ themeId: "rose", mode: "light" })).toContain(
      "--color-primary: #321f1a;",
    );
  });

  it("el panel-admin sin tienda mantiene PANEL_BASE_ACCENT en ambos modos", () => {
    for (const mode of ["light", "dark"] as const) {
      const css = buildAdminThemeCss({ themeId: null, mode });
      const expected = renderAdminCss({
        surface: "panel-admin",
        mode,
        primaryColor: PANEL_BASE_ACCENT[mode],
      });
      expect(css, `sin tienda/${mode}`).toBe(expected);
    }
  });

  it("el acento oscuro del panel no cambia el storefront ni los temas de tienda", () => {
    const storefront = buildStorefrontThemeHead({
      themeId: "velvet-noir",
      mode: "dark",
    });
    expect(storefront.css).toContain(
      '[data-theme="velvet-noir"][data-color-mode="dark"]',
    );
    expect(storefront.css).toContain("--color-primary: #FFFFFF;");
    expect(storefront.css).not.toContain("data-surface");
    // El seed del panel es el primario oscuro estático del tema, no una
    // mutación del tema del storefront.
    expect(getTheme("velvet-noir").modes.dark.primary).toBe("#FFFFFF");
  });
});
