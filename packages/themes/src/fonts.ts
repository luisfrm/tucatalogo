import {
  FONT_BASE_PATH,
  LATIN_UNICODE_RANGE,
  THEME_FONTS,
  type FontSlug,
  type ThemeFontFile,
} from "./font-catalog";
import { THEME_IDS, type ThemeId } from "./ids";
import { THEME_MANIFEST } from "./themes/manifest";
import { ThemeNotAvailableError } from "./types";

export { FONT_BASE_PATH, LATIN_UNICODE_RANGE, THEME_FONTS };
export type { FontSlug, ThemeFontFile };

/**
 * Font slugs per theme derived directly from `THEME_MANIFEST`.
 */
export const THEME_FONT_SLUGS = Object.fromEntries(
  THEME_MANIFEST.map((theme) => [theme.id, theme.fontSlugs]),
) as Record<ThemeId, readonly FontSlug[]>;

export function themeFontFiles(themeId: string): ThemeFontFile[] {
  if (!(THEME_IDS as readonly string[]).includes(themeId)) {
    throw new ThemeNotAvailableError(themeId);
  }
  const slugs = THEME_FONT_SLUGS[themeId as ThemeId];
  const unique = Array.from(new Set(slugs));
  return unique.map((slug) => THEME_FONTS[slug]);
}

export interface RenderFontFaceOptions {
  /** Prefijo público donde la app sirve los woff2. */
  basePath?: string;
  /** Limita la salida a unas familias (por defecto, todas). */
  families?: readonly FontSlug[];
}

export function renderFontFaceCss(options: RenderFontFaceOptions = {}): string {
  const basePath = (options.basePath ?? FONT_BASE_PATH)
    .replace(/\/+$/, "")
    .replace(/["<>;]/g, "");
  const slugs =
    options.families ??
    (Object.keys(THEME_FONTS) as FontSlug[]);

  return slugs
    .map((slug) => {
      const font = THEME_FONTS[slug];
      return [
        "@font-face {",
        `  font-family: "${font.family}";`,
        `  font-style: ${font.style};`,
        `  font-weight: ${font.weight};`,
        "  font-display: swap;",
        `  src: url("${basePath}/${font.file}") format("woff2");`,
        `  unicode-range: ${font.unicodeRange};`,
        "}",
      ].join("\n");
    })
    .join("\n\n");
}

export function renderFontFaceStyleTag(
  options: RenderFontFaceOptions = {},
): string {
  return `<style data-fonts="self-hosted">${renderFontFaceCss(options)}</style>`;
}

/* ------------------------------------------------------------------ *
 * Identidad de marca compartida (commercial + console)
 * ------------------------------------------------------------------ */

/**
 * Par tipográfico de las superficies de marca (commercial y console):
 * Fraunces (display/variable) y Figtree (UI humanista). El storefront Rosé usa
 * ahora Fraunces + Overpass + Azeret Mono (paleta del layout vitrina), pero la
 * marca mantiene su propia voz y Figtree sigue self-hosted para ella.
 */
export const BRAND_FONT_SLUGS = ["fraunces", "figtree"] as const satisfies readonly FontSlug[];

export type BrandFontSlug = (typeof BRAND_FONT_SLUGS)[number];

/**
 * Métricas de la webfont en fracción del em (`hhea`, que en estas familias
 * coincide con `OS/2` typo y con `USE_TYPO_METRICS` activo):
 * - Fraunces: upem 2000, ascender 1956, descender ‑510, lineGap 0;
 * - Figtree: upem 1000, ascender 950, descender ‑250, lineGap 0.
 */
export const BRAND_WEBFONT_METRICS: Record<
  BrandFontSlug,
  { ascent: number; descent: number; lineGap: number }
> = {
  fraunces: { ascent: 1956 / 2000, descent: 510 / 2000, lineGap: 0 },
  figtree: { ascent: 950 / 1000, descent: 250 / 1000, lineGap: 0 },
};

/**
 * Ancho de la webfont ÷ ancho de la cara local, medido en Chromium sobre el
 * texto real de la landing (titulares a su tamaño efectivo, con
 * `font-optical-sizing: auto` y su `letter-spacing`):
 * - Fraunces pesa un 7.25 % más que Georgia Regular en los mismos cuerpos
 *   (~40 px el `h1`, 28/24/18/16 px el resto);
 * - Figtree y Arial empatan (±0.2 %) en los cuerpos de 14–18 px.
 *
 * Se mide sobre los textos y cuerpos reales, no sobre una muestra a 400 px:
 * Fraunces es variable en el eje `opsz` y a tamaños grandes se estrecha, así
 * que extrapolar desde una única muestra da una base falsa.
 */
export const BRAND_FALLBACK_WIDTH_RATIO: Record<BrandFontSlug, number> = {
  fraunces: 1.0725,
  figtree: 1,
};

/**
 * Métricas de la fuente de sustitución para que `font-display: swap` no mueva
 * el layout:
 * - `size-adjust` = ancho de la webfont ÷ ancho de la cara local;
 * - `ascent/descent-override` = métrica de la webfont ÷ `size-adjust`
 *   (el override se aplica sobre el em ya escalado).
 *
 * Todo se deriva de `BRAND_WEBFONT_METRICS` y `BRAND_FALLBACK_WIDTH_RATIO`:
 * una sola fuente de verdad, sin porcentajes copiados a mano.
 */
export interface ThemeFontFallback {
  slug: FontSlug;
  /** Nombre con el que se registra la cara de sustitución. */
  family: string;
  /** Candidatas `local()`, en orden de preferencia. */
  localSources: readonly string[];
  /** Ancho de la webfont ÷ ancho de la cara local. */
  sizeAdjustRatio: number;
  sizeAdjust: string;
  ascentOverride: string;
  descentOverride: string;
  lineGapOverride: string;
}

function percentOfEm(value: number): string {
  return `${Math.round(value * 100 * 100) / 100}%`;
}

function fallbackMetrics(
  slug: BrandFontSlug,
  family: string,
  localSources: readonly string[],
): ThemeFontFallback {
  const metrics = BRAND_WEBFONT_METRICS[slug];
  const ratio = BRAND_FALLBACK_WIDTH_RATIO[slug];
  return {
    slug,
    family,
    localSources,
    sizeAdjustRatio: ratio,
    sizeAdjust: percentOfEm(ratio),
    ascentOverride: percentOfEm(metrics.ascent / ratio),
    descentOverride: percentOfEm(metrics.descent / ratio),
    lineGapOverride: percentOfEm(metrics.lineGap / ratio),
  };
}

/**
 * `local()` solo casa con nombres de familia instalados de verdad: los
 * genéricos (`Serif`, `sans-serif`) y los alias inexistentes (`Georgia Pro`)
 * no resuelven y dejan la cara sin `src`, es decir, sin ajuste métrico.
 *
 * Georgia (Windows y macOS) se resuelve aquí como **Georgia Regular**: la cara
 * que declara este `@font-face` no lleva `font-weight`, así que cubre 400 y es
 * la que se usa también en los titulares de 600. La cadena de Arial es
 * métricamente coherente (Arial, Helvetica Neue y Helvetica comparten anchos).
 */
export const THEME_FONT_FALLBACKS: Record<BrandFontSlug, ThemeFontFallback> = {
  fraunces: fallbackMetrics("fraunces", "Fraunces Fallback", ["Georgia"]),
  figtree: fallbackMetrics("figtree", "Figtree Fallback", [
    "Arial",
    "Helvetica Neue",
    "Helvetica",
  ]),
};

/** `@font-face` de sustitución con métricas ajustadas (sin descarga). */
export function renderFallbackFontFaceCss(
  families: readonly BrandFontSlug[] = BRAND_FONT_SLUGS,
): string {
  return families
    .map((slug) => {
      const fallback = THEME_FONT_FALLBACKS[slug];
      const local = fallback.localSources.map((name) => `local("${name}")`).join(", ");
      return [
        "@font-face {",
        `  font-family: "${fallback.family}";`,
        `  src: ${local};`,
        `  size-adjust: ${fallback.sizeAdjust};`,
        `  ascent-override: ${fallback.ascentOverride};`,
        `  descent-override: ${fallback.descentOverride};`,
        `  line-gap-override: ${fallback.lineGapOverride};`,
        "}",
      ].join("\n");
    })
    .join("\n\n");
}

/**
 * `@font-face` de la marca: las dos familias reales (self-hosted, latin) más
 * sus sustituciones ajustadas. Un único bloque para commercial y console.
 */
export function renderBrandFontFaceCss(
  options: RenderFontFaceOptions = {},
): string {
  return `${renderFontFaceCss({
    ...options,
    families: options.families ?? BRAND_FONT_SLUGS,
  })}\n\n${renderFallbackFontFaceCss()}`;
}

/** `<link rel="preload">` de las familias indicadas (una por familia). */
export function fontPreloadLinks(
  families: readonly BrandFontSlug[] = BRAND_FONT_SLUGS,
  basePath: string = FONT_BASE_PATH,
): string {
  return fontPreloadHrefs(families, basePath)
    .map(
      (href) =>
        `<link rel="preload" href="${href}" as="font" type="font/woff2" crossorigin="anonymous" />`,
    )
    .join("\n");
}

/**
 * Rutas públicas de precarga, para que las apps React puedan emitir `<link>`
 * reales en el `<head>` en lugar de HTML en crudo.
 */
export function fontPreloadHrefs(
  families: readonly BrandFontSlug[] = BRAND_FONT_SLUGS,
  basePath: string = FONT_BASE_PATH,
): string[] {
  const base = basePath.replace(/\/+$/, "");
  return families.map((slug) => `${base}/${THEME_FONTS[slug].file}`);
}

/**
 * Preload de las familias del tema (variable: un fichero por familia).
 * PLAN §9.6: solo lo que se usa en el primer viewport.
 */
export function themePreloadLinks(
  themeId: string,
  basePath: string = FONT_BASE_PATH,
): string {
  const base = basePath.replace(/\/+$/, "");
  return themeFontFiles(themeId)
    .map(
      (font) =>
        `<link rel="preload" href="${base}/${font.file}" as="font" type="font/woff2" crossorigin="anonymous" />`,
    )
    .join("\n");
}
