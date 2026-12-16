import {
  OTP_COOLDOWN_SECONDS,
  resolveSignupApiError,
  resolveSlugCheckCopy,
  type SignupApiErrorDescription,
} from "@tucatalogo/shared";
import { CURRENCIES, type Currency, type SlugCheckReason } from "@tucatalogo/types";

import type { FieldErrors } from "./types";

/**
 * Mensajes en español del registro.
 *
 * El copy por `code`/`reason` vive en el mapa único de `@tucatalogo/shared`.
 * Aquí solo quedan los textos propios del formulario (moneda) y adaptadores
 * de forma del error del API.
 */

export { OTP_COOLDOWN_SECONDS };

const CURRENCY_LABELS: Record<Currency, string> = {
  USD: "Dólar estadounidense (USD)",
  EUR: "Euro (EUR)",
  COP: "Peso colombiano (COP)",
  VES: "Bolívar (VES)",
  ARS: "Peso argentino (ARS)",
};

export interface CurrencyOption {
  value: Currency;
  label: string;
}

/** Opciones del selector, en el orden de `CURRENCIES` (sin moneda por defecto). */
export const CURRENCY_OPTIONS: readonly CurrencyOption[] = CURRENCIES.map((currency) => ({
  value: currency,
  label: CURRENCY_LABELS[currency],
}));

export function currencyLabel(currency: Currency): string {
  return CURRENCY_LABELS[currency];
}

/** Mensajes de la comprobación en vivo del slug (motivos del API). */
export type SlugReason = SlugCheckReason;

export function slugReasonMessage(reason: SlugReason): string {
  return resolveSlugCheckCopy(reason);
}

/** Forma mínima de `ApiClientError` (sin acoplar el navegador al paquete). */
export interface ApiErrorLike {
  status: number;
  code: string;
  message: string;
  reason?: string;
  details?: { path: string; message: string }[];
  requestId?: string;
}

export interface ApiErrorDescription extends SignupApiErrorDescription {
  /** Errores por campo listos para pintar junto al input. */
  errors: FieldErrors;
}

/**
 * `ApiClientError` sin importar el paquete en el navegador: basta con la forma
 * del error que serializa `packages/api-client`.
 */
export function isApiErrorLike(error: unknown): error is ApiErrorLike {
  if (typeof error !== "object" || error === null) return false;
  const candidate = error as { status?: unknown; code?: unknown; message?: unknown };
  return (
    typeof candidate.status === "number" &&
    typeof candidate.code === "string" &&
    typeof candidate.message === "string"
  );
}

/** Traduce el error del API al contrato del registro usando el mapa compartido. */
export function describeSignupApiError(error: ApiErrorLike): ApiErrorDescription {
  return resolveSignupApiError(error);
}
