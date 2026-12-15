import { CURRENCY_MINOR_EXPONENT } from "@tucatalogo/shared";
import type { Currency } from "@tucatalogo/types";

import { MAX_PRICE_MINOR } from "./urls";
import type { CatalogSort } from "./urls";

/**
 * Modelo de filtros del catálogo `/catalogo`: `Categoría` y `Precio máximo`
 * (issue #8). Las opciones, el contador de activos y la conversión de precio
 * mayor ↔ unidad mínima viven aquí, sin DOM.
 */
export interface CategoryFilterOption {
  value: string | null;
  label: string;
}

export interface AppliedCatalogFilters {
  category: string | null;
  /** Precio máximo aplicado en la URL, en unidad mínima; `null` = sin filtro. */
  maxPrice?: number | null;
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
  if (typeof filters.maxPrice === "number") count += 1;
  return count;
}

/**
 * Convierte lo que se escribe en el input (`42`, `38.5`, `38,5`) a unidad
 * mínima entera con `CURRENCY_MINOR_EXPONENT`, sin aritmética flotante.
 * Vacío, inválido o fuera de rango → `null` (nunca se reenvía al API).
 */
export function majorToMinor(input: string, currency: Currency): number | null {
  const exponent = CURRENCY_MINOR_EXPONENT[currency];
  const raw = input.replace(/[\s\u00a0]/g, "");
  if (raw.length === 0) return null;
  if (!/^\d+(?:[.,]\d+)?$/.test(raw)) return null;

  const [integerPart = "0", fractionPart = ""] = raw.split(/[.,]/);
  if (fractionPart.length > exponent) return null;

  const factor = 10 ** exponent;
  const paddedFraction = fractionPart.padEnd(exponent, "0");
  const value =
    Number.parseInt(integerPart, 10) * factor +
    (paddedFraction.length > 0 ? Number.parseInt(paddedFraction, 10) : 0);

  if (!Number.isSafeInteger(value) || value < 0 || value > MAX_PRICE_MINOR) return null;
  return value;
}

/** Valor del input en unidad mayor a partir de `maxPrice` en unidad mínima. */
export function minorToMajorInput(amountMinor: number, currency: Currency): string {
  if (!Number.isInteger(amountMinor) || amountMinor < 0) return "";
  const exponent = CURRENCY_MINOR_EXPONENT[currency];
  const factor = 10 ** exponent;
  const integerPart = Math.floor(amountMinor / factor);
  const fractionPart = String(amountMinor % factor)
    .padStart(exponent, "0")
    .replace(/0+$/, "");
  return fractionPart.length > 0 ? `${integerPart}.${fractionPart}` : String(integerPart);
}

/** Tope del input en unidades de la moneda (`max` del `<input type="number">`). */
export function maxPriceMajorLimit(currency: Currency): number {
  return MAX_PRICE_MINOR / 10 ** CURRENCY_MINOR_EXPONENT[currency];
}

export type MaxPriceInputResult =
  | { ok: true; value: number | null }
  | { ok: false; error: string };

/**
 * Valida el borrador del input antes de navegar: vacío = quitar filtro,
 * válido = unidad mínima, inválido = error accesible (nunca descarta en
 * silencio ni navega).
 */
export function validateMaxPriceInput(input: string, currency: Currency): MaxPriceInputResult {
  if (input.replace(/[\s\u00a0]/g, "").length === 0) return { ok: true, value: null };
  const value = majorToMinor(input, currency);
  if (value === null) {
    return {
      ok: false,
      error: `Escribe un precio máximo válido (máximo ${CURRENCY_MINOR_EXPONENT[currency]} decimales).`,
    };
  }
  return { ok: true, value };
}
