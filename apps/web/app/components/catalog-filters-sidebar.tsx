import { cn } from "@tucatalogo/ui";
import { Link } from "react-router";

import { categoryFilterOptions } from "~/lib/catalog-filters";
import type { CatalogQuery } from "~/lib/urls";
import { catalogHref } from "~/lib/urls";

export interface CatalogCategoryData {
  slug: string;
  label: string;
  productCount: number;
}

/**
 * Sidebar de filtros en escritorio (≥1024px). En móvil no se muestra: los
 * filtros viven en el popover de `MobileFilterPopover`.
 *
 * El filtro `Precio máximo` (#8) se añadirá como nueva sección aquí, usando
 * `categoryFilterOptions`/`activeFilterCount` como base.
 */
export function CatalogFiltersSidebar({
  categories,
  query,
  siteId,
}: {
  categories: CatalogCategoryData[];
  query: CatalogQuery;
  siteId: string | null;
}) {
  const options = categoryFilterOptions(categories);

  return (
    <aside
      aria-label="Filtros de producto"
      className="sticky top-24 hidden self-start rounded-[var(--radius-card,var(--radius-md))] border-[length:var(--border-width)] border-border bg-surface-2 p-5 lg:flex lg:flex-col lg:gap-5"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-body text-lg font-semibold text-text">Filtros</h2>
        <Link
          to={catalogHref({ siteId })}
          className="inline-flex min-h-10 items-center text-sm font-medium text-primary underline underline-offset-4 hover:text-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)] focus-visible:ring-offset-2"
        >
          Limpiar
        </Link>
      </div>

      <section aria-labelledby="filtro-categoria-titulo" className="flex flex-col gap-3">
        <h3 id="filtro-categoria-titulo" className="text-sm font-semibold text-text">
          Categoría
        </h3>
        <ul className="flex flex-wrap gap-2">
          {options.map((option) => {
            const selected = option.value === query.category;
            return (
              <li key={option.value ?? "todas"}>
                <Link
                  to={catalogHref({
                    category: option.value,
                    q: query.q,
                    sort: query.sort,
                    siteId,
                  })}
                  aria-current={selected ? "page" : undefined}
                  className={cn(
                    "inline-flex min-h-10 items-center rounded-full border-[length:var(--border-width)] px-4 text-sm font-medium transition-colors",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--color-bg)]",
                    selected
                      ? "border-primary bg-primary text-on-primary"
                      : "border-border bg-surface text-text hover:border-border-strong hover:bg-surface-2",
                  )}
                >
                  {option.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </section>

      {/* #8: filtro Precio máximo (maxPrice) */}
    </aside>
  );
}
