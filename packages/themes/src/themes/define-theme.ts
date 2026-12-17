import type { ColorMode } from "@tucatalogo/types";

import { isHexColor, type ThemeColorProfile } from "../color";
import { THEME_FONTS, type FontSlug } from "../font-catalog";
import {
  THEME_EXTRA_VAR_KEYS,
  THEME_TOKEN_CSS_VARS,
  THEME_TOKEN_KEYS,
  type ThemeExtraVarKey,
  type ThemeTokens,
} from "../tokens";
import type {
  ThemeDefinition,
  ThemeFontFamilies,
  ThemeStyleVars,
} from "../types";

const CUSTOM_PROPERTY_PATTERN = /^--[a-z0-9-]+$/;
const UNSAFE_EXTRA_VALUE_PATTERN = /[<>;{}]/;
const CANONICAL_EXTRA_VAR_SET = new Set<string>(THEME_EXTRA_VAR_KEYS);

function assertSafeExtraValue(themeId: string, name: string, value: unknown, suffix = ""): asserts value is string {
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(
      `[themes] ${themeId}: ExtraVar ${name}${suffix} sin valor.`,
    );
  }
  if (UNSAFE_EXTRA_VALUE_PATTERN.test(value)) {
    throw new Error(
      `[themes] ${themeId}: ExtraVar ${name} contiene caracteres no permitidos.`,
    );
  }
}

export interface DefineThemeInput<Id extends string = string> {
  id: Id;
  name: string;
  description: string;
  defaultPrimaryColor: string;
  defaultPreviewMode?: ColorMode;
  colorProfile: ThemeColorProfile;
  fonts: ThemeFontFamilies;
  fontSlugs: readonly FontSlug[];
  highlights: readonly string[];
  styleVars: ThemeStyleVars;
  modes: Record<ColorMode, ThemeTokens>;
}

/**
 * Valida el contrato completo de tokens (§10.2) y deriva la metadata del
 * picker. Un token ausente o un color con formato inválido rompe en carga:
 * no se publica un tema incompleto que luego herede valores de otro (P1).
 */
export function defineTheme<const Id extends string>(
  input: DefineThemeInput<Id>,
): ThemeDefinition<Id> {
  if (!isHexColor(input.defaultPrimaryColor)) {
    throw new Error(
      `[themes] ${input.id}: defaultPrimaryColor inválido (${input.defaultPrimaryColor}).`,
    );
  }

  if (!Array.isArray(input.fontSlugs) || input.fontSlugs.length === 0) {
    throw new Error(`[themes] ${input.id}: fontSlugs debe declarar al menos una fuente.`);
  }
  for (const slug of input.fontSlugs) {
    if (!(slug in THEME_FONTS)) {
      throw new Error(`[themes] ${input.id}: fontSlug desconocido (${slug}).`);
    }
  }

  for (const mode of ["light", "dark"] as const) {
    const tokens = input.modes[mode];
    if (!tokens) {
      throw new Error(`[themes] ${input.id}: falta el modo ${mode}.`);
    }
    for (const key of THEME_TOKEN_KEYS) {
      const value = tokens[key];
      if (typeof value !== "string" || value.trim() === "") {
        throw new Error(
          `[themes] ${input.id}/${mode}: token sin valor (${key}).`,
        );
      }
      if (THEME_TOKEN_CSS_VARS[key].startsWith("--color-") && !isHexColor(value)) {
        throw new Error(
          `[themes] ${input.id}/${mode}: ${key} debe ser hex #RRGGBB (${value}).`,
        );
      }
    }
  }

  const styleVars = input.styleVars;
  if (!styleVars || typeof styleVars !== "object") {
    throw new Error(`[themes] ${input.id}: falta el contrato ExtraVar.`);
  }

  // Reject unknown ExtraVar keys so themes cannot drift outside the closed contract.
  for (const name of Object.keys(styleVars)) {
    if (!CUSTOM_PROPERTY_PATTERN.test(name)) {
      throw new Error(`[themes] ${input.id}: ExtraVar con nombre inválido (${name}).`);
    }
    if (!CANONICAL_EXTRA_VAR_SET.has(name)) {
      throw new Error(`[themes] ${input.id}: ExtraVar fuera del contrato (${name}).`);
    }
  }

  // Require every canonical ExtraVar key to be present and valid in both modes.
  for (const name of THEME_EXTRA_VAR_KEYS) {
    const value = (styleVars as Readonly<Record<string, unknown>>)[name];
    if (typeof value === "string") {
      assertSafeExtraValue(input.id, name, value);
    } else if (value && typeof value === "object") {
      const modeMap = value as Partial<Record<ColorMode, unknown>>;
      for (const mode of ["light", "dark"] as const) {
        assertSafeExtraValue(input.id, name, modeMap[mode], ` (${mode})`);
      }
    } else {
      throw new Error(`[themes] ${input.id}: ExtraVar ${name as ThemeExtraVarKey} sin valor.`);
    }
  }

  const light = input.modes.light;

  return {
    id: input.id,
    name: input.name,
    description: input.description,
    defaultPrimaryColor: input.defaultPrimaryColor,
    modes: input.modes,
    colorProfile: input.colorProfile,
    fontFamilies: input.fonts,
    fontSlugs: input.fontSlugs,
    styleVars,
    metadata: {
      id: input.id,
      name: input.name,
      description: input.description,
      defaultPrimaryColor: input.defaultPrimaryColor,
      swatches: [
        light.primary,
        light.accent,
        light.bg,
        light.surface2,
      ],
      fonts: input.fonts,
      availableModes: ["light", "dark"] as const,
      defaultPreviewMode: input.defaultPreviewMode ?? "light",
      highlights: input.highlights,
    },
  };
}
