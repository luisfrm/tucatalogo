import { describe, expect, it } from "vitest";

import { contrastRatio } from "../src/color";
import { THEME_IDS } from "../src/ids";
import { emitThemeCss, themeExtraVars } from "../src/injector";
import { THEME_TOKEN_KEYS } from "../src/tokens";
import { defineTheme } from "../src/themes/define-theme";
import { getTheme, listImplementedThemes } from "../src/themes/index";
import { HOME_GRADIENT_RULES, gradientHexStops } from "./contrast-rules";

const MODES = ["light", "dark"] as const;

describe("gradiente de fondo de la home por tema (#10)", () => {
  it("los 5 temas definen --bg-home en claro y oscuro como ExtraVar sin tocar los 31 tokens", () => {
    expect(THEME_TOKEN_KEYS).toHaveLength(31);
    expect(THEME_TOKEN_KEYS).not.toContain("bgHome");

    for (const theme of listImplementedThemes()) {
      for (const mode of MODES) {
        const vars = themeExtraVars(theme.id, mode);
        const gradient = vars["--bg-home"];
        expect(gradient, `${theme.id}/${mode}`).toMatch(/^linear-gradient\(/);
        expect(gradient, `${theme.id}/${mode}`).toMatch(/#[0-9a-f]{6}/i);

        const css = emitThemeCss(theme.id, mode);
        expect(css, `${theme.id}/${mode}`).toContain(`  --bg-home: ${gradient};`);
        expect(css).toContain("color-scheme:");

        for (const name of Object.keys(getTheme(theme.id).styleVars)) {
          expect(name, `${theme.id}/${mode}`).toMatch(/^--[a-z0-9-]+$/);
          expect(THEME_TOKEN_KEYS as readonly string[]).not.toContain(name);
        }
      }

      const light = themeExtraVars(theme.id, "light")["--bg-home"];
      const dark = themeExtraVars(theme.id, "dark")["--bg-home"];
      expect(light, `${theme.id}: claro y oscuro no pueden compartir gradiente`).not.toBe(dark);
    }
  });

  it("cada tema tiene su propio gradiente (ninguno se repite entre temas o modos)", () => {
    const gradients = listImplementedThemes().flatMap((theme) =>
      MODES.map((mode) => themeExtraVars(theme.id, mode)["--bg-home"]),
    );
    expect(gradients).toHaveLength(THEME_IDS.length * MODES.length);
    expect(new Set(gradients).size).toBe(THEME_IDS.length * MODES.length);
  });

  it("texto, texto secundario y enlaces cumplen AA sobre todos los stops en los 10 pares", () => {
    for (const theme of listImplementedThemes()) {
      for (const mode of MODES) {
        const tokens = theme.modes[mode];
        const gradient = themeExtraVars(theme.id, mode)["--bg-home"];
        const stops = gradientHexStops(gradient);
        expect(stops.length, `${theme.id}/${mode} stops`).toBeGreaterThanOrEqual(2);

        for (const stop of stops) {
          for (const rule of HOME_GRADIENT_RULES) {
            const ratio = contrastRatio(tokens[rule.fg], stop);
            expect(
              ratio,
              `${theme.id}/${mode} · ${rule.label}: ${tokens[rule.fg]} sobre ${stop} = ${ratio.toFixed(2)}:1`,
            ).toBeGreaterThanOrEqual(rule.min);
          }
        }
      }
    }
  });

  it("defineTheme exige valores válidos en las ExtraVars por modo", () => {
    const rose = getTheme("rose");
    const base = {
      id: "rose" as const,
      name: rose.name,
      description: rose.description,
      defaultPrimaryColor: rose.defaultPrimaryColor,
      colorProfile: rose.colorProfile,
      fonts: rose.fontFamilies,
      fontSlugs: rose.fontSlugs,
      highlights: rose.metadata.highlights,
      modes: rose.modes,
    };

    expect(() =>
      defineTheme({
        ...base,
        styleVars: {
          ...rose.styleVars,
          "--bg-home": { light: "linear-gradient(red, blue)", dark: "" },
        },
      }),
    ).toThrow(/sin valor|vacío/i);

    expect(() =>
      defineTheme({
        ...base,
        styleVars: {
          ...rose.styleVars,
          "--bg-home": {
            light: "red;} body{display:none",
            dark: "linear-gradient(red, blue)",
          },
        },
      }),
    ).toThrow(/no permitidos/);
  });
});
