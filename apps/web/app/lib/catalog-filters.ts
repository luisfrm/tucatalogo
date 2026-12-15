import type { CatalogSort } from "./urls";

/**
 * Modelo de filtros del catálogo `/catalogo`.
 *
 * Hoy solo existe `Categoría`; #8 añade `Precio máximo` (`maxPrice`) sobre esta
 * misma estructura (opciones, contador de activos y hueco en sidebar/popover).
 */
export interface CategoryFilterOption {
  value: string | null;
  label: string;
}

export interface AppliedCatalogFilters {
  category: string | null;
  /** #8: `maxPrice?: number | null;` */
}

export interface SortFilterOption {
  value: CatalogSort;
  label: string;
}

export const sortFilterOptions: readonly SortFilterOption[] = [
  { value: "default", label: "Por defecto" },
  { value: "price-asc", label: "Menor precio" },
  { value: "price-desc", label: "Mayor precio" },
];

export function categoryFilterOptions(
  categories: ReadonlyArray<{ slug: string; label: string; productCount?: number }>,
): CategoryFilterOption[] {
  return [
    { value: null, label: "Todas" },
    ...categories.map((category) => ({
      value: category.slug,
      label:
        category.productCount === undefined
          ? category.label
          : `${category.label} (${category.productCount})`,
    })),
  ];
}

/** Cuenta solo filtros aplicados en la URL (no la búsqueda ni el borrador). */
export function activeFilterCount(filters: AppliedCatalogFilters): number {
  let count = 0;
  if (filters.category) count += 1;
  // #8: if (filters.maxPrice !== undefined && filters.maxPrice !== null) count += 1;
  return count;
}
