import { useState } from "react";
import type { ThemeMetadata } from "@tucatalogo/themes";
import type { ColorMode } from "@tucatalogo/types";
import { Button, ThemeSelector, cn } from "@tucatalogo/ui";

import { RealStorefrontPreview } from "~/components/real-storefront-preview";

/**
 * Paso 2 del registro: elección de tema con preview real en claro y oscuro.
 * Reutiliza `ThemeSelector`/`ThemePreview`: cada preview queda aislado en su
 * contenedor y declara las fuentes y variables de su tema. El color lo define
 * el tema; no hay selector de color por tienda.
 */
export function ThemePicker({
  themes,
  value,
  onChange,
  error,
}: {
  themes: readonly ThemeMetadata[];
  value: string | null;
  onChange: (themeId: string) => void;
  error?: string;
}) {
  const selectedTheme = themes.find((t) => t.id === value) ?? themes[0];
  const [previewMode, setPreviewMode] = useState<ColorMode>(
    selectedTheme?.defaultPreviewMode ?? "light",
  );

  return (
    <ThemeSelector
      id="signup-theme"
      tabIndex={-1}
      name="themeId"
      themes={themes}
      value={value}
      onValueChange={(nextThemeId) => {
        onChange(nextThemeId);
        const next = themes.find((theme) => theme.id === nextThemeId);
        setPreviewMode(next?.defaultPreviewMode ?? "light");
      }}
      legend="Tema de tu tienda"
      description="Cada tema define su propia paleta con contraste AA, tipografía y radios, con versión clara y oscura."
      headerAction={
        <div
          role="group"
          aria-label="Modo de vista previa"
          className="inline-flex shrink-0 items-center gap-1 self-start rounded-[var(--radius-md)] border border-border bg-surface-2 p-1"
        >
          {(["light", "dark"] as const).map((modeOption) => (
            <Button
              key={modeOption}
              type="button"
              onClick={() => setPreviewMode(modeOption)}
              aria-pressed={previewMode === modeOption}
              variant="ghost"
              size="sm"
              className={cn(
                "h-auto min-h-0 rounded-[var(--radius-sm)] px-2.5 py-1 text-xs font-medium sm:h-auto",
                previewMode === modeOption
                  ? "bg-surface text-text shadow-sm hover:bg-surface"
                  : "text-text-muted hover:bg-transparent hover:text-text",
              )}
            >
              {modeOption === "light" ? "Claro" : "Oscuro"}
            </Button>
          ))}
        </div>
      }
      previewMode={(theme) =>
        theme.id === value ? previewMode : theme.defaultPreviewMode
      }
      renderPreview={(theme) => (
        <RealStorefrontPreview themeId={theme.id} viewport="mobile" />
      )}
      showFonts
      error={error}
      errorId="signup-theme-error"
      className="gap-5 outline-none"
    />
  );
}
