import type { ThemeMetadata } from "@tucatalogo/themes";
import { useId, type ReactNode } from "react";

import { cn } from "./cn";
import { ThemePreview, type ThemePreviewMode } from "./theme-preview";

export interface ThemeSelectorProps {
  themes: readonly ThemeMetadata[];
  /** Id del input radio enviado en el formulario (`themeId`). */
  name?: string;
  value: string | null;
  /** Selecciona un tema; escribe `themeId`, nunca un color. */
  onValueChange: (themeId: string) => void;
  legend: string;
  description?: string;
  /** Acción extra en la cabecera (p. ej. alternar claro/oscuro del preview). */
  headerAction?: ReactNode;
  /** Modo de cada preview: fijo o resuelto por tema. */
  previewMode?: ThemePreviewMode | ((theme: ThemeMetadata) => ThemePreviewMode);
  /** Contenido del preview aislado; si falta, mock neutro mínimo. */
  renderPreview?: (theme: ThemeMetadata, mode: ThemePreviewMode) => ReactNode;
  /** Muestra las familias tipográficas del tema al pie de la tarjeta. */
  showFonts?: boolean;
  /** Error de validación del campo `themeId` (se muestra y se enlaza con aria). */
  error?: string;
  errorId?: string;
  id?: string;
  selectedLabel?: string;
  className?: string;
  /** Permite enfocar el fieldset por id (p. ej. gestión de foco entre pasos). */
  tabIndex?: number;
}

function DefaultThemePreview() {
  return (
    <div className="flex flex-col gap-2 bg-bg p-3 font-body text-text">
      <div className="flex items-center justify-between gap-2">
        <span
          className="font-heading text-xs font-semibold"
          style={{
            fontWeight: "var(--font-heading-weight, 600)",
            letterSpacing: "var(--tracking-heading, -0.02em)",
          }}
        >
          Mi tienda
        </span>
        <span className="rounded-full bg-primary-subtle px-2 py-0.5 text-[9px] font-semibold text-primary">
          Nuevo
        </span>
      </div>
      <div className="flex items-center justify-between gap-2 rounded-[var(--radius-card,var(--radius-lg))] border-[length:var(--border-width)] border-border bg-surface p-2 shadow-[var(--shadow-sm)]">
        <span className="flex flex-col gap-1">
          <span className="h-2 w-16 rounded-full bg-text" />
          <span className="h-1.5 w-10 rounded-full bg-text-muted" />
        </span>
        <span className="rounded-[var(--radius-button,var(--radius-md))] bg-primary px-2 py-1 text-[10px] font-semibold text-on-primary">
          Comprar
        </span>
      </div>
    </div>
  );
}

/**
 * Selector de tema accesible y reutilizable (panel y registro): radios nativos
 * dentro de `fieldset`/`legend`, tarjetas con el chrome en los tokens de la
 * página y un `ThemePreview` aislado por tarjeta. Escribe `themeId`; el color
 * lo define el tema. Funciona en SSR sin depender de JS para pintarse.
 */
export function ThemeSelector({
  themes,
  name = "themeId",
  value,
  onValueChange,
  legend,
  description,
  headerAction,
  previewMode = "light",
  renderPreview,
  showFonts = false,
  error,
  errorId,
  id,
  selectedLabel = "Elegido",
  className,
  tabIndex,
}: ThemeSelectorProps) {
  const generatedId = useId();
  const fieldsetId = id ?? `${generatedId}-theme`;
  const resolvedErrorId = errorId ?? `${fieldsetId}-error`;
  const descriptionId = description ? `${fieldsetId}-description` : undefined;
  const describedBy = error
    ? resolvedErrorId
    : descriptionId;

  return (
    <fieldset
      id={fieldsetId}
      tabIndex={tabIndex}
      aria-describedby={describedBy}
      className={cn("flex flex-col gap-2", className)}
    >
      <legend className="text-sm font-medium">{legend}</legend>

      {description || headerAction ? (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            {description ? (
              <p id={descriptionId} className="text-xs text-text-muted">
                {description}
              </p>
            ) : null}
          </div>
          {headerAction}
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {themes.map((theme) => {
          const selected = value === theme.id;
          const mode =
            typeof previewMode === "function"
              ? previewMode(theme)
              : previewMode;

          return (
            <label
              key={theme.id}
              className={cn(
                "relative flex cursor-pointer flex-col gap-3 rounded-[var(--radius-lg)] border bg-surface p-3 text-text transition-colors",
                "hover:border-border-strong hover:shadow-sm",
                "has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[var(--color-ring)] has-[:focus-visible]:ring-offset-2 has-[:focus-visible]:ring-offset-[var(--color-bg)]",
                selected
                  ? "border-[var(--color-ring)] ring-2 ring-[var(--color-ring)] ring-offset-2 ring-offset-[var(--color-bg)]"
                  : "border-border",
              )}
            >
              <span className="flex items-start justify-between gap-2">
                <span className="flex min-w-0 items-start gap-2">
                  <input
                    type="radio"
                    name={name}
                    value={theme.id}
                    checked={selected}
                    onChange={() => onValueChange(theme.id)}
                    className="mt-0.5 size-4 shrink-0 cursor-pointer accent-[var(--color-primary)]"
                  />
                  <span className="min-w-0">
                    <span className="block font-heading text-sm font-semibold">
                      {theme.name}
                    </span>
                    <span className="mt-0.5 block text-xs text-text-muted">
                      {theme.description}
                    </span>
                  </span>
                </span>
                {selected ? (
                  <span className="shrink-0 rounded-full border border-border-strong bg-surface-2 px-2 py-0.5 text-[11px] font-medium text-text">
                    {selectedLabel}
                  </span>
                ) : null}
              </span>

              <div className="overflow-hidden rounded-[var(--radius-md)] border border-border">
                <ThemePreview themeId={theme.id} mode={mode}>
                  {renderPreview ? (
                    renderPreview(theme, mode)
                  ) : (
                    <DefaultThemePreview />
                  )}
                </ThemePreview>
              </div>

              <span className="flex flex-wrap items-center justify-between gap-2">
                <span aria-hidden="true" className="flex items-center gap-1.5">
                  {theme.swatches.slice(0, 4).map((swatch) => (
                    <span
                      key={swatch}
                      className="size-3 rounded-full border border-black/10"
                      style={{ backgroundColor: swatch }}
                    />
                  ))}
                </span>
                {showFonts ? (
                  <span className="text-[11px] font-medium text-text-muted">
                    {theme.fonts.heading} + {theme.fonts.body}
                  </span>
                ) : null}
              </span>
            </label>
          );
        })}
      </div>

      {error ? (
        <p id={resolvedErrorId} className="text-xs font-medium text-danger">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}
