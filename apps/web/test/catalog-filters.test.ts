import { describe, expect, it } from "vitest";

import {
  activeFilterCount,
  categoryFilterOptions,
  majorToMinor,
  maxPriceMajorLimit,
  minorToMajorInput,
  sortFilterOptions,
  validateMaxPriceInput,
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
    expect(activeFilterCount({ category: null, maxPrice: 4200 })).toBe(1);
    expect(activeFilterCount({ category: null, maxPrice: 0 })).toBe(1);
    expect(activeFilterCount({ category: "ojos", maxPrice: 4200 })).toBe(2);
    expect(activeFilterCount({ category: "ojos", maxPrice: null })).toBe(1);
  });

  it("convierte precio máximo de unidad mayor a unidad mínima sin errores de coma flotante", () => {
    expect(majorToMinor("42", "USD")).toBe(4200);
    expect(majorToMinor("38.5", "EUR")).toBe(3850);
    expect(majorToMinor("38,5", "USD")).toBe(3850);
    expect(majorToMinor("0.01", "COP")).toBe(1);
    expect(majorToMinor("0", "VES")).toBe(0);
    expect(majorToMinor(" 1 000 ", "ARS")).toBe(100_000);
    expect(majorToMinor("1000000", "USD")).toBe(100_000_000);

    for (const raw of ["", "  ", "abc", "-1", "12.345", "1000000.01", "1.2.3"]) {
      expect(majorToMinor(raw, "USD"), raw).toBeNull();
    }
  });

  it("formatea la unidad mínima para el input mayor sin ceros sobrantes", () => {
    expect(minorToMajorInput(4200, "USD")).toBe("42");
    expect(minorToMajorInput(3850, "USD")).toBe("38.5");
    expect(minorToMajorInput(4205, "EUR")).toBe("42.05");
    expect(minorToMajorInput(0, "COP")).toBe("0");
    expect(minorToMajorInput(100, "USD")).toBe("1");
  });

  it("expone las opciones de orden del selector", () => {
    expect(sortFilterOptions).toEqual([
      { value: "default", label: "Por defecto" },
      { value: "price-asc", label: "Menor precio" },
      { value: "price-desc", label: "Mayor precio" },
    ]);
  });

  it("deriva el tope del input en unidad mayor sin hardcodear la moneda", () => {
    expect(maxPriceMajorLimit("USD")).toBe(1_000_000);
    expect(maxPriceMajorLimit("COP")).toBe(1_000_000);
    expect(maxPriceMajorLimit("EUR")).toBe(1_000_000);
  });

  it("valida el borrador de precio máximo: vacío quita el filtro e inválido da error", () => {
    expect(validateMaxPriceInput("", "USD")).toEqual({ ok: true, value: null });
    expect(validateMaxPriceInput("  ", "USD")).toEqual({ ok: true, value: null });
    expect(validateMaxPriceInput("42", "USD")).toEqual({ ok: true, value: 4200 });
    expect(validateMaxPriceInput("38.5", "EUR")).toEqual({ ok: true, value: 3850 });
    expect(validateMaxPriceInput("0", "USD")).toEqual({ ok: true, value: 0 });

    for (const raw of ["abc", "-5", "12.345", "1000000.01"]) {
      const result = validateMaxPriceInput(raw, "USD");
      expect(result.ok, raw).toBe(false);
      if (!result.ok) expect(result.error.length).toBeGreaterThan(0);
    }
  });
});
