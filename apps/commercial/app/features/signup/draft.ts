import { CURRENCIES, type Currency } from "@tucatalogo/types";

import type { OwnerDraft } from "./types";

/** Clave de la copia no sensible del registro (nunca contraseña ni OTP). */
export const SIGNUP_DRAFT_STORAGE_KEY = "tucatalogo_signup_draft_v1";

/** Campos no sensibles que sobreviven a una recarga del registro. */
export interface SignupDraftSnapshot {
  name?: string;
  email?: string;
  storeName?: string;
  slug?: string;
  currency?: OwnerDraft["currency"];
  themeId?: string;
}

/**
 * Lee un borrador guardado y **solo** conserva los campos conocidos. Un
 * borrador antiguo con `primaryColor` (u otros campos retirados) se ignora sin
 * romper el flujo; JSON corrupto devuelve `null`.
 */
export function parseSignupDraft(raw: string): SignupDraftSnapshot | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return null;
  }

  const data = parsed as Record<string, unknown>;
  const snapshot: SignupDraftSnapshot = {};
  if (typeof data.name === "string") snapshot.name = data.name;
  if (typeof data.email === "string") snapshot.email = data.email;
  if (typeof data.storeName === "string") snapshot.storeName = data.storeName;
  if (typeof data.slug === "string") snapshot.slug = data.slug;
  if (
    typeof data.currency === "string" &&
    (CURRENCIES as readonly string[]).includes(data.currency)
  ) {
    snapshot.currency = data.currency as Currency;
  }
  if (typeof data.themeId === "string") snapshot.themeId = data.themeId;
  return snapshot;
}
