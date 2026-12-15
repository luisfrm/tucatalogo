import { renderThemePreviewCss } from "@tucatalogo/themes";
import type { ReactNode } from "react";

import { cn } from "./cn";

export type ThemePreviewMode = "light" | "dark";

export interface ThemePreviewProps {
  /** Id de un tema implementado (`rose`, `nude-studio`, …). */
  themeId: string;
  mode?: ThemePreviewMode;
  className?: string;
  children?: ReactNode;
  /**
   * Nombre accesible del preview. Si se omite, el bloque se marca como
   * decorativo (`aria-hidden`): las tarjetas del selector ya llevan el texto
   * del tema en su radio/etiqueta.
   */
  ariaLabel?: string;
}

/**
 * Contenedor aislado de un tema de tienda para previews (panel y registro).
 *
 * El CSS lo emite el emisor único de `packages/themes` (31 tokens + ExtraVars
 * + `@font-face` solo de las familias de ese tema) dentro del propio contenedor
 * `[data-theme][data-color-mode]`, con `isolation: isolate`. Las variables solo
 * se heredan hacia sus hijos: nunca contaminan ancestros, hermanos ni el chrome
 * neutro del panel. Sin JS de cliente y sin FOUC (SSR).
 */
export function ThemePreview({
  themeId,
  mode = "light",
  className,
  children,
  ariaLabel,
}: ThemePreviewProps) {
  const css = renderThemePreviewCss({ themeId, mode });

  return (
    <div
      data-theme={themeId}
      data-color-mode={mode}
      role={ariaLabel ? "img" : undefined}
      aria-hidden={ariaLabel ? undefined : "true"}
      aria-label={ariaLabel}
      className={cn("overflow-hidden", className)}
      style={{ isolation: "isolate" }}
    >
      <style dangerouslySetInnerHTML={{ __html: css }} />
      {children}
    </div>
  );
}
