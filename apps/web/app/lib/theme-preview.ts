import { renderThemeCssFor, type ThemeMetadata } from "@tucatalogo/themes";

/**
 * CSS de las tarjetas de preview del picker de temas.
 *
 * Usa los tokens estáticos de cada tema (sin color de cliente): el color lo
 * define el tema. Devuelve **solo CSS**: `settings-form.tsx` lo mete en un
 * `<style dangerouslySetInnerHTML>`, así que no puede contener etiquetas
 * `<style>` anidadas (eso rompía la hidratación con `<style><style>`).
 */
export function buildThemePreviewCss(
  themes: readonly ThemeMetadata[],
): string {
  return themes
    .flatMap((theme) => [
      renderThemeCssFor({ themeId: theme.id, mode: "light" }),
      renderThemeCssFor({ themeId: theme.id, mode: "dark" }),
    ])
    .join("\n");
}
