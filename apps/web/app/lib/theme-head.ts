import {
  FONT_BASE_PATH,
  renderAdminCss,
  renderFontFaceCss,
  renderThemeBootstrap,
  renderThemeCss,
  themeFontFiles,
} from "@tucatalogo/themes";
import type { ColorMode } from "@tucatalogo/types";

import type { StorefrontThemeHead } from "./store-context";

/**
 * Acento neutro del **surface** de administración (`packages/themes` lo usa en
 * `PANEL_NEUTRAL`). El color no es customizable (lo fija el tema), así que el
 * panel usa siempre esta base neutra explícita.
 */
export const PANEL_BASE_ACCENT: Record<ColorMode, string> = {
  light: "#3E4650",
  dark: "#C7D0DC",
};

/**
 * Injector SSR (PLAN §10.5): el servidor resuelve tema + modo y el `<head>`
 * sale con las CSS vars antes del primer pintado. El color lo fija el tema
 * (no hay color de tienda en el contrato, issue #9).
 *
 * React Router necesita CSS como texto dentro de un `<style>` propio de React,
 * así que se usan los export de `packages/themes` que devuelven CSS
 * (`renderThemeCss`/`renderAdminCss`) y el bootstrap se usa para resolver y
 * validar tema, modo y tokens. Un tema inválido lanza
 * (`ThemeNotAvailableError`): nunca hay tema por defecto.
 */
export function buildStorefrontThemeHead(input: {
  themeId: string;
  mode: ColorMode;
}): StorefrontThemeHead {
  const bootstrap = renderThemeBootstrap({
    themeId: input.themeId,
    mode: input.mode,
  });

  const fonts = themeFontFiles(bootstrap.themeId);

  return {
    themeId: bootstrap.themeId,
    mode: bootstrap.mode,
    css: renderThemeCss(bootstrap.themeId, bootstrap.tokens, bootstrap.mode),
    fontFaceCss: renderFontFaceCss({
      basePath: FONT_BASE_PATH,
      families: fonts.map((font) => font.slug),
    }),
    preloadHrefs: fonts.map((font) => `${FONT_BASE_PATH}/${font.file}`),
  };
}

/**
 * `/panel-admin` usa la superficie neutra de administración con la base neutra
 * explícita como acento (PLAN §10.4). Sin fuentes decorativas del storefront.
 */
export function buildAdminThemeCss(input: { mode: ColorMode }): string {
  return renderAdminCss({
    surface: "panel-admin",
    mode: input.mode,
    primaryColor: PANEL_BASE_ACCENT[input.mode],
  });
}
