import { cn } from "@tucatalogo/ui";

/**
 * Variante compartida por los chips de categoría (chips móviles, sidebar y
 * radios del modal de filtros): pill `min-h-8`, borde `border` cuando está
 * inactivo, activo sin borde, hover `surface-container-high` y tipografía
 * label-md; el foco accesible de 2px se conserva.
 */
export function categoryChipVariants(active: boolean): string {
  return cn(
    "inline-flex min-h-8 items-center rounded-full px-4 py-1 text-xs leading-4 font-semibold tracking-[0.3px] transition-colors",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--color-bg)]",
    active
      ? "bg-primary text-on-primary"
      : "border-[length:var(--border-width)] border-border bg-surface text-text hover:bg-surface-container-high",
  );
}
