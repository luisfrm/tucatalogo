import type { ColorMode } from "@tucatalogo/types";

import type { ThemeColorProfile } from "./color";
import type { FontSlug } from "./font-catalog";
import type { ThemeId } from "./ids";
import type { ThemeExtraVarKey, ThemeTokens } from "./tokens";

/** Familias tipográficas del tema (sin la pila de fallback). */
export interface ThemeFontFamilies {
  heading: string;
  body: string;
}

/** Metadata que consume el picker del registro (PLAN §10.3). */
export interface ThemeMetadata<Id extends string = ThemeId> {
  id: Id;
  name: string;
  description: string;
  /** Color de marca por defecto del tema, `#RRGGBB`. */
  defaultPrimaryColor: string;
  /** Muestras para la tarjeta del picker: primario, acento, fondo y superficie. */
  swatches: readonly string[];
  /** Nombres de familia tal como se cargan en `@font-face`. */
  fonts: ThemeFontFamilies;
  /** Modos que el tema implementa. */
  availableModes: readonly ColorMode[];
  /** Modo sugerido para previsualizar el tema (p. ej. dark en Velvet Noir). */
  defaultPreviewMode: ColorMode;
  /** Frases cortas para la tarjeta del picker. */
  highlights: readonly string[];
}

/**
 * Valor de una ExtraVar del tema: un string (se emite igual en claro y oscuro)
 * o un par claro/oscuro cuando la variable depende del modo (p. ej. `--bg-home`).
 * Las ExtraVars son aditivas: no forman parte del contrato de 31 tokens.
 */
export type ThemeStyleVarValue = string | Readonly<Record<ColorMode, string>>;

/** Closed ExtraVars map requiring every canonical key defined in `THEME_EXTRA_VAR_KEYS`. */
export type ThemeStyleVars = Readonly<Record<ThemeExtraVarKey, ThemeStyleVarValue>>;

export interface ThemeDefinition<Id extends string = ThemeId> {
  id: Id;
  name: string;
  description: string;
  /** Color de marca del cliente (puede requerir ajuste OKLCH para AA). */
  defaultPrimaryColor: string;
  modes: Record<ColorMode, ThemeTokens>;
  /** Perfil del motor OKLCH: cómo se deriva el primario del cliente. */
  colorProfile: ThemeColorProfile;
  fontFamilies: ThemeFontFamilies;
  /** Self-hosted font slugs used by this theme, derived into `THEME_FONT_SLUGS`. */
  fontSlugs: readonly FontSlug[];
  /** Variables CSS aditivas de personalidad (peso, tracking, radios de tarjeta/botón, fondo de home). */
  styleVars: ThemeStyleVars;
  /** Metadata del picker derivada del tema (misma fuente de verdad). */
  metadata: ThemeMetadata<Id>;
}

/** Resuelve las ExtraVars del tema para un modo concreto (sin defaults silenciosos). */
export function resolveThemeStyleVars(
  styleVars: ThemeDefinition["styleVars"],
  mode: ColorMode,
): Record<string, string> {
  const resolved: Record<string, string> = {};
  for (const [name, value] of Object.entries(styleVars)) {
    if (typeof value === "string") {
      resolved[name] = value;
      continue;
    }
    const modeValue = value[mode];
    if (typeof modeValue !== "string" || modeValue.trim() === "") {
      throw new Error(`[themes] ExtraVar ${name} sin valor para el modo ${mode}.`);
    }
    resolved[name] = modeValue;
  }
  return resolved;
}

export class ThemeNotAvailableError extends Error {
  readonly status = 500;
  readonly code = "THEME_NOT_AVAILABLE";

  constructor(readonly themeId: string) {
    super(`Tema no implementado o desconocido: ${themeId}`);
    this.name = "ThemeNotAvailableError";
  }
}
