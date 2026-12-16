import { describe, expect, it } from "vitest";

import {
  activeFilterCount,
  categoryFilterOptions,
  effectiveMaxPrice,
  isMaxPricePreservingTarget,
  majorToMinor,
  maxPriceInputMatchesApplied,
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
  it("arma las opciones de categoría sin contadores y con la opción Todos", () => {
    expect(categoryFilterOptions(categories)).toEqual([
      { value: null, label: "Todos" },
      { value: "labios", label: "Labios" },
      { value: "ojos", label: "Ojos" },
    ]);
  });

  it("decide si el precio escrito difiere del aplicado para Enter/blur", () => {
    expect(maxPriceInputMatchesApplied("42", 4200, "USD")).toBe(true);
    expect(maxPriceInputMatchesApplied(" 42 ", 4200, "USD")).toBe(true);
    expect(maxPriceInputMatchesApplied("", null, "USD")).toBe(true);
    expect(maxPriceInputMatchesApplied("  ", null, "USD")).toBe(true);
    expect(maxPriceInputMatchesApplied("42", 5000, "USD")).toBe(false);
    expect(maxPriceInputMatchesApplied("", 4200, "USD")).toBe(false);
    expect(maxPriceInputMatchesApplied("abc", 4200, "USD")).toBe(false);
    expect(maxPriceInputMatchesApplied("abc", null, "USD")).toBe(false);
    expect(maxPriceInputMatchesApplied("38,5", 3850, "EUR")).toBe(true);
  });

  it("solo difiere el blur hacia los chips del sidebar que transportan el pendiente", () => {
    expect(isMaxPricePreservingTarget(null)).toBe(false);
    expect(isMaxPricePreservingTarget(undefined)).toBe(false);
    expect(isMaxPricePreservingTarget({})).toBe(false);
    expect(isMaxPricePreservingTarget({ closest: () => null })).toBe(false);
    expect(
      isMaxPricePreservingTarget({
        closest: (selector: string) =>
          selector.includes("data-preserves-pending-max-price") ? {} : null,
      }),
    ).toBe(true);

    // Un enlace/botón/input normal NO difiere: el blur debe navegar.
    expect(isMaxPricePreservingTarget({ closest: () => null })).toBe(false);

    // El selector que se consulta es el atributo de chip, no cualquier interactivo.
    const seen: string[] = [];
    isMaxPricePreservingTarget({
      closest: (selector: string) => {
        seen.push(selector);
        return null;
      },
    });
    expect(seen[0]).toContain("data-preserves-pending-max-price");
    expect(seen[0]).not.toContain("a[href]");
  });

  it("conserva el precio pendiente validado en los enlaces del sidebar", () => {
    expect(effectiveMaxPrice(undefined, 4200)).toBe(4200);
    expect(effectiveMaxPrice(undefined, null)).toBeNull();
    expect(effectiveMaxPrice(5000, 4200)).toBe(5000);
    expect(effectiveMaxPrice(0, 4200)).toBe(0);
    expect(effectiveMaxPrice(null, 4200)).toBeNull();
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

  it("distingue rango y decimales en el error usando MAX_PRICE_MINOR y el exponente", () => {
    const range = validateMaxPriceInput("1000000000", "USD");
    const tooBig = validateMaxPriceInput("1000000.01", "EUR");
    const negative = validateMaxPriceInput("-5", "COP");
    const decimals = validateMaxPriceInput("10.999", "USD");
    const text = validateMaxPriceInput("abc", "USD");

    for (const result of [range, tooBig, negative, decimals, text]) {
      expect(result.ok, JSON.stringify(result)).toBe(false);
    }
    if (range.ok || tooBig.ok || negative.ok || decimals.ok || text.ok) return;

    // Todos los errores cubren el tope real en unidades mayores y el máximo de decimales.
    for (const error of [range.error, tooBig.error, negative.error, decimals.error, text.error]) {
      expect(error).toContain("entre 0 y 1 000 000");
      expect(error).toContain("2 decimales");
    }
    // El de rango habla de rango; el de decimales habla de decimales; no son el mismo texto.
    expect(range.error).toMatch(/entre 0 y 1 000 000/i);
    expect(range.error).not.toBe(decimals.error);
    expect(decimals.error).toMatch(/decimales/i);
    expect(decimals.error).not.toContain("debe estar entre");
    expect(tooBig.error).toBe(range.error);
    expect(negative.error).toBe(range.error);
    expect(text.error).not.toBe(range.error);
    expect(text.error).not.toBe(decimals.error);
  });
});
