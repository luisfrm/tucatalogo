import type { ThemeTokens } from "../src/tokens";

/**
 * Lista canónica única de reglas de contraste AA (PLAN §10.7 y §10.4):
 * la usan los 10 pares tema/modo y todas las superficies de administración
 * (`panel-admin` con el acento de cada tema y con la base neutra, `console` y
 * `commercial`) en claro y oscuro.
 */
export const CONTRAST_RULES: Array<{
  label: string;
  fg: keyof ThemeTokens;
  bg: keyof ThemeTokens;
  min: number;
}> = [
  { label: "texto sobre fondo", fg: "text", bg: "bg", min: 4.5 },
  { label: "texto sobre superficie", fg: "text", bg: "surface", min: 4.5 },
  { label: "texto sobre superficie 2", fg: "text", bg: "surface2", min: 4.5 },
  { label: "texto secundario", fg: "textMuted", bg: "surface", min: 4.5 },
  { label: "texto secundario sobre superficie 2", fg: "textMuted", bg: "surface2", min: 4.5 },
  { label: "texto de botón primario", fg: "onPrimary", bg: "primary", min: 4.5 },
  { label: "texto de botón en hover", fg: "onPrimary", bg: "primaryHover", min: 4.5 },
  { label: "enlace primario", fg: "primary", bg: "surface", min: 4.5 },
  { label: "texto sobre sutil", fg: "text", bg: "primarySubtle", min: 4.5 },
  { label: "primario sobre sutil", fg: "primary", bg: "primarySubtle", min: 4.5 },
  { label: "acento como texto", fg: "accent", bg: "surface", min: 4.5 },
  { label: "texto sobre acento", fg: "accentOn", bg: "accent", min: 4.5 },
  { label: "precio", fg: "price", bg: "surface", min: 4.5 },
  { label: "botón WhatsApp", fg: "onWhatsapp", bg: "whatsapp", min: 4.5 },
  { label: "estado success", fg: "success", bg: "surface", min: 4.5 },
  { label: "estado warning", fg: "warning", bg: "surface", min: 4.5 },
  { label: "estado danger", fg: "danger", bg: "surface", min: 4.5 },
  { label: "texto sobre botón danger", fg: "textInverse", bg: "danger", min: 4.5 },
  { label: "foco sobre fondo", fg: "ring", bg: "bg", min: 3 },
  { label: "foco sobre superficie", fg: "ring", bg: "surface", min: 3 },
  // Input/Select/Textarea focus uses --color-primary border (>= 2px) against control background.
  { label: "borde de foco de control sobre superficie", fg: "primary", bg: "surface", min: 3 },
  { label: "borde de foco de control sobre fondo", fg: "primary", bg: "bg", min: 3 },
  { label: "borde fuerte de control", fg: "borderStrong", bg: "surface", min: 3 },
  { label: "borde divisorio visible", fg: "border", bg: "surface", min: 1.2 },
];

/**
 * Reglas AA para la home linktree (#10): texto, texto secundario y enlaces se
 * pintan directamente sobre los stops de `--bg-home`, así que cada stop debe
 * mantener el contraste mínimo. Se aplica a los 5 temas en claro y oscuro.
 */
export const HOME_GRADIENT_RULES: Array<{
  label: string;
  fg: keyof ThemeTokens;
  min: number;
}> = [
  { label: "texto sobre gradiente de la home", fg: "text", min: 4.5 },
  { label: "texto secundario sobre gradiente de la home", fg: "textMuted", min: 4.5 },
  { label: "enlace primario sobre gradiente de la home", fg: "primary", min: 4.5 },
];

/**
 * Reglas AA para las superficies ExtraVar (`--color-surface-container` y
 * `--color-surface-container-high`): fondo de la imagen de la card y hover de
 * chips (#24). El texto y el texto secundario se pintan sobre ellas.
 */
export const EXTRA_SURFACE_CONTRAST_RULES: Array<{
  label: string;
  fg: keyof ThemeTokens;
  bgVar: string;
  min: number;
}> = [
  { label: "texto sobre surface-container", fg: "text", bgVar: "--color-surface-container", min: 4.5 },
  { label: "texto secundario sobre surface-container", fg: "textMuted", bgVar: "--color-surface-container", min: 4.5 },
  { label: "texto sobre surface-container-high", fg: "text", bgVar: "--color-surface-container-high", min: 4.5 },
  { label: "texto secundario sobre surface-container-high", fg: "textMuted", bgVar: "--color-surface-container-high", min: 4.5 },
];

/** Stops hex `#RRGGBB` de un valor `linear-gradient(...)` del tema. */
export function gradientHexStops(gradient: string): string[] {
  return gradient.match(/#[0-9a-f]{6}\b/gi) ?? [];
}
