import { nudeStudioTheme } from "./nude-studio";
import { roseTheme } from "./rose";
import { solDeVeranoTheme } from "./sol-de-verano";
import { urbanSlateTheme } from "./urban-slate";
import { velvetNoirTheme } from "./velvet-noir";

/**
 * Single source of truth for registered store themes.
 * `THEME_IDS`, `REGISTRY`, and `THEME_FONT_SLUGS` all derive from this tuple.
 */
export const THEME_MANIFEST = [
  roseTheme,
  nudeStudioTheme,
  velvetNoirTheme,
  solDeVeranoTheme,
  urbanSlateTheme,
] as const;
