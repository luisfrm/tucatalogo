import { cn } from "@tucatalogo/ui";
import { Link } from "react-router";

/** Variante compartida por chips de categoría (móvil, sidebar y modal). */
export function categoryChipVariants(active: boolean): string {
  return cn(
    "inline-flex min-h-8 items-center rounded-full px-4 py-1 text-xs leading-4 font-semibold tracking-[0.3px] transition-colors",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--color-bg)]",
    active
      ? "bg-primary text-on-primary"
      : "border-[length:var(--border-width)] border-border bg-surface text-text hover:bg-surface-container-high",
  );
}

/** Estado vacío/neutral reutilizable en catálogo y búsqueda. */
export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="rounded-[var(--radius-card,var(--radius-md))] border-[length:var(--border-width)] border-border bg-surface px-6 py-10 text-center">
      <p className="font-body text-lg font-semibold">{title}</p>
      {description ? <p className="mx-auto mt-1 max-w-md text-sm text-text-muted">{description}</p> : null}
      {action ? <div className="mt-4 flex justify-center">{action}</div> : null}
    </div>
  );
}

export function CategoryChip({
  to,
  active,
  children,
}: {
  to: string;
  active: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link
      to={to}
      preventScrollReset
      aria-current={active ? "page" : undefined}
      className={categoryChipVariants(active)}
    >
      {children}
    </Link>
  );
}
