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
    { value: null, label: "Todos" },
    ...categories.map((category) => ({
      value: category.slug,
      label: category.label,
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

type MaxPriceDraftCheck =
  | { ok: true; value: number | null }
  | { ok: false; reason: "format" | "range" | "decimals" };

function checkMaxPriceDraft(input: string, currency: Currency): MaxPriceDraftCheck {
  const exponent = CURRENCY_MINOR_EXPONENT[currency];
  const raw = input.replace(/[\s\u00a0]/g, "");
  if (raw.length === 0) return { ok: true, value: null };
  if (!/^-?\d+(?:[.,]\d+)?$/.test(raw)) return { ok: false, reason: "format" };
  if (raw.startsWith("-")) return { ok: false, reason: "range" };

  const [integerPart = "0", fractionPart = ""] = raw.split(/[.,]/);
  if (fractionPart.length > exponent) return { ok: false, reason: "decimals" };

  const factor = 10 ** exponent;
  const paddedFraction = fractionPart.padEnd(exponent, "0");
  const value =
    Number.parseInt(integerPart, 10) * factor +
    (paddedFraction.length > 0 ? Number.parseInt(paddedFraction, 10) : 0);

  if (!Number.isSafeInteger(value) || value < 0 || value > MAX_PRICE_MINOR) {
    return { ok: false, reason: "range" };
  }
  return { ok: true, value };
}

/**
 * Convierte lo que se escribe en el input (`42`, `38.5`, `38,5`) a unidad
 * mínima entera con `CURRENCY_MINOR_EXPONENT`, sin aritmética flotante.
 * Vacío, inválido o fuera de rango → `null` (nunca se reenvía al API).
 */
export function majorToMinor(input: string, currency: Currency): number | null {
  const result = checkMaxPriceDraft(input, currency);
  return result.ok ? result.value : null;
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

/** Tope legible con separador de miles (`1 000 000`) y decimales mínimos. */
export function formatMaxPriceLimit(currency: Currency): string {
  const limit = maxPriceMajorLimit(currency);
  const [integerPart = "0", fractionPart = ""] = limit.toFixed(8).split(".");
  const grouped = integerPart.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  const trimmedFraction = fractionPart.replace(/0+$/, "");
  return trimmedFraction.length > 0 ? `${grouped},${trimmedFraction}` : grouped;
}

/**
 * `true` si el valor escrito representa el mismo filtro ya aplicado en la URL
 * (incluido vacío ↔ sin filtro). Un valor inválido nunca coincide: debe
 * mostrar error en Enter/blur en vez de navegar.
 */
export function maxPriceInputMatchesApplied(
  input: string,
  appliedMaxPrice: number | null,
  currency: Currency,
): boolean {
  const result = validateMaxPriceInput(input, currency);
  return result.ok && result.value === appliedMaxPrice;
}

const FILTER_CONTROL_SELECTOR =
  'a[href], button, input, select, textarea, summary, [role="button"], [role="link"], [role="radio"], [role="combobox"]';

/**
 * `true` cuando el foco del blur se mueve a otro control interactivo (chip,
 * enlace, botón, input…): el blur no debe navegar porque ese control hará su
 * propia navegación y chocaría con un `to` calculado con la query anterior.
 */
export function isInteractiveFilterTarget(target: unknown): boolean {
  if (!target || typeof target !== "object") return false;
  const candidate = target as { closest?: unknown };
  if (typeof candidate.closest !== "function") return false;
  return Boolean((candidate.closest as (selector: string) => unknown)(FILTER_CONTROL_SELECTOR));
}

/**
 * Precio máximo que deben llevar los enlaces del sidebar: si un blur dejó un
 * valor validado pendiente (foco movido a otro control), se conserva en los
 * enlaces para que el clic no lo pierda.
 */
export function effectiveMaxPrice(
  pendingMaxPrice: number | null | undefined,
  appliedMaxPrice: number | null,
): number | null {
  return pendingMaxPrice === undefined ? appliedMaxPrice : pendingMaxPrice;
}

export type MaxPriceInputResult =
  | { ok: true; value: number | null }
  | { ok: false; error: string };

/**
 * Valida el borrador del input antes de navegar: vacío = quitar filtro,
 * válido = unidad mínima, inválido = error accesible que distingue rango de
 * decimales/formato (nunca descarta en silencio ni navega).
 */
export function validateMaxPriceInput(input: string, currency: Currency): MaxPriceInputResult {
  const result = checkMaxPriceDraft(input, currency);
  if (result.ok) return result;

  const limit = formatMaxPriceLimit(currency);
  const exponent = CURRENCY_MINOR_EXPONENT[currency];
  const decimals = exponent === 1 ? "1 decimal" : `${exponent} decimales`;
  const range = `entre 0 y ${limit}`;

  if (result.reason === "range") {
    return {
      ok: false,
      error: `El precio máximo debe estar ${range}, máximo ${decimals}.`,
    };
  }
  if (result.reason === "decimals") {
    return {
      ok: false,
      error: `El precio máximo admite como máximo ${decimals} (${range}).`,
    };
  }
  return {
    ok: false,
    error: `Escribe un precio máximo válido: ${range}, máximo ${decimals}.`,
  };
}
