/**
 * Calling code options for the panel's Phone and WhatsApp selectors.
 *
 * Options display only the numeric prefix (`+58`, `+34`, `+57`, `+54`, `+1`)
 * plus `"Otro"`. The external contract is unchanged: the form composes `phone`
 * (`+<code> <local>`) and `whatsappNumber` (`<code><local>`, E.164 without `+`).
 * With `"Otro"`, the full international value is preserved as entered.
 */

export const PHONE_COUNTRIES = [
  { id: "VE", name: "Venezuela", code: "58" },
  { id: "ES", name: "España", code: "34" },
  { id: "CO", name: "Colombia", code: "57" },
  { id: "AR", name: "Argentina", code: "54" },
  { id: "US", name: "Estados Unidos", code: "1" },
] as const;

export type ListedPhoneCountry = (typeof PHONE_COUNTRIES)[number]["id"];
export const OTHER_PHONE_COUNTRY = "OTHER" as const;
export type PhoneCountry = ListedPhoneCountry | typeof OTHER_PHONE_COUNTRY;

export const DEFAULT_PHONE_COUNTRY: PhoneCountry = "VE";

export const PHONE_COUNTRY_OPTIONS: readonly { value: PhoneCountry; label: string }[] = [
  ...PHONE_COUNTRIES.map((country) => ({
    value: country.id,
    label: `+${country.code}`,
  })),
  { value: OTHER_PHONE_COUNTRY, label: "Otro" },
];

/** Códigos de más largo a más corto: 58, 34, 57, 54 y por último 1. */
const COUNTRIES_LONGEST_CODE_FIRST = [...PHONE_COUNTRIES].sort(
  (a, b) => b.code.length - a.code.length,
);

export interface PhoneFieldValue {
  country: PhoneCountry;
  local: string;
}

export function phoneCountryCode(country: ListedPhoneCountry): string {
  const found = PHONE_COUNTRIES.find((item) => item.id === country);
  if (!found) throw new Error(`Unknown phone country: ${country}`);
  return found.code;
}

/** Vacío → Venezuela con local vacío (el campo sigue guardando `null`). */
export function parseStoredPhone(value: string | null | undefined): PhoneFieldValue {
  const raw = (value ?? "").trim();
  if (raw.length === 0) return { country: DEFAULT_PHONE_COUNTRY, local: "" };

  for (const country of COUNTRIES_LONGEST_CODE_FIRST) {
    const match = new RegExp(`^\\+${country.code} ?(\\d+)$`).exec(raw);
    if (match) return { country: country.id, local: match[1] ?? "" };
  }

  return { country: OTHER_PHONE_COUNTRY, local: raw };
}

/** Vacío → Venezuela con local vacío. WhatsApp guarda dígitos E.164 sin `+`. */
export function parseStoredWhatsapp(value: string | null | undefined): PhoneFieldValue {
  const raw = (value ?? "").trim();
  if (raw.length === 0) return { country: DEFAULT_PHONE_COUNTRY, local: "" };

  for (const country of COUNTRIES_LONGEST_CODE_FIRST) {
    const match = new RegExp(`^${country.code}(\\d+)$`).exec(raw);
    if (match) return { country: country.id, local: match[1] ?? "" };
  }

  return { country: OTHER_PHONE_COUNTRY, local: raw };
}

/** `phone` guardado: `+<código> <dígitos locales>`; con «Otro», el valor tal cual. */
export function composePhone(country: PhoneCountry, local: string): string {
  const trimmed = local.trim();
  if (country === OTHER_PHONE_COUNTRY) return trimmed;
  const code = phoneCountryCode(country);
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length === 0) return "";
  return `+${code} ${digits}`;
}

/** `whatsappNumber` guardado: `<código><dígitos locales>` sin `+`; con «Otro», tal cual. */
export function composeWhatsappNumber(country: PhoneCountry, local: string): string {
  const trimmed = local.trim();
  if (country === OTHER_PHONE_COUNTRY) return trimmed;
  const code = phoneCountryCode(country);
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length === 0) return "";
  return `${code}${digits}`;
}
