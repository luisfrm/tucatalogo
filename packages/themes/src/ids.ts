import { THEME_MANIFEST } from "./themes/manifest";

/**
 * Official MVP theme IDs derived from `THEME_MANIFEST` (PLAN §10.3).
 * `getTheme` never falls back to a default when an id is unknown.
 */
export type ThemeId = (typeof THEME_MANIFEST)[number]["id"];

export const THEME_IDS = THEME_MANIFEST.map((theme) => theme.id) as readonly ThemeId[];
