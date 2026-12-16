import { Link } from "react-router";

import { categoryChipVariants } from "~/lib/category-chips";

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
