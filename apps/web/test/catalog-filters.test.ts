import { describe, expect, it } from "vitest";

import {
  activeFilterCount,
  categoryFilterOptions,
  sortFilterOptions,
} from "../app/lib/catalog-filters";

const categories = [
  { slug: "labios", label: "Labios", productCount: 1 },
  { slug: "ojos", label: "Ojos", productCount: 2 },
];

describe("filtros del catálogo", () => {
  it("arma las opciones de categoría con contador y la opción Todas", () => {
    expect(categoryFilterOptions(categories)).toEqual([
      { value: null, label: "Todas" },
      { value: "labios", label: "Labios (1)" },
      { value: "ojos", label: "Ojos (2)" },
    ]);
  });

  it("cuenta solo los filtros aplicados (no el borrador ni la búsqueda)", () => {
    expect(activeFilterCount({ category: null })).toBe(0);
    expect(activeFilterCount({ category: "ojos" })).toBe(1);
  });

  it("expone las opciones de orden del selector", () => {
    expect(sortFilterOptions).toEqual([
      { value: "default", label: "Por defecto" },
      { value: "price-asc", label: "Menor precio" },
      { value: "price-desc", label: "Mayor precio" },
    ]);
  });
});
