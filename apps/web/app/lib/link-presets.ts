import { whatsappNumberSchema } from "@tucatalogo/types";

/**
 * Presets de la tarjeta «Nuevo enlace» de `/panel-admin/enlaces`.
 *
 * Solo rellenan `label` y `url` del formulario existente (el usuario puede
 * editarlos antes de enviar); nunca envían ni crean el enlace por su cuenta.
 * La validación final sigue siendo `storeLinkCreateSchema` en el action.
 */

export const LINK_PRESETS = [
  {
    id: "catalogo",
    label: "Catálogo",
    linkLabel: "Catálogo",
    needsInput: false,
  },
  {
    id: "whatsapp",
    label: "WhatsApp",
    linkLabel: "WhatsApp",
    needsInput: true,
    inputLabel: "Número de WhatsApp",
    inputPlaceholder: "584141234567",
    inputHint: "Con código de país, sin + (entre 8 y 15 dígitos).",
  },
  {
    id: "instagram",
    label: "Instagram",
    linkLabel: "Instagram",
    needsInput: true,
    inputLabel: "Usuario de Instagram",
    inputPlaceholder: "@mi.usuario",
    inputHint: "Puedes escribirlo con o sin @.",
  },
  {
    id: "facebook",
    label: "Facebook",
    linkLabel: "Facebook",
    needsInput: true,
    inputLabel: "Usuario de Facebook",
    inputPlaceholder: "@mi.usuario",
    inputHint: "Puedes escribirlo con o sin @.",
  },
  {
    id: "tiktok",
    label: "TikTok",
    linkLabel: "TikTok",
    needsInput: true,
    inputLabel: "Usuario de TikTok",
    inputPlaceholder: "@mi.usuario",
    inputHint: "Puedes escribirlo con o sin @.",
  },
] as const;

export type LinkPreset = (typeof LINK_PRESETS)[number];
export type LinkPresetId = LinkPreset["id"];

/** Botón opcional «Otro»: solo limpia los campos del formulario. */
export const CLEAR_LINK_PRESET = { id: "otro", label: "Otro" } as const;

export type LinkPresetErrorReason =
  | "LINK_WHATSAPP_NUMBER_INVALID"
  | "LINK_USERNAME_INVALID";

export interface LinkPresetLink {
  label: string;
  url: string;
}

export type LinkPresetResult =
  | { ok: true; link: LinkPresetLink }
  | { ok: false; reason: LinkPresetErrorReason };

const USERNAME_PATTERN = /^[A-Za-z0-9._]{1,50}$/;

export function presetById(id: LinkPresetId): LinkPreset {
  const found = LINK_PRESETS.find((preset) => preset.id === id);
  if (!found) throw new Error(`Unknown link preset: ${id}`);
  return found;
}

/** Misma regla que Ajustes: E.164 sin `+`, solo dígitos (8–15). */
export function normalizeWhatsappNumber(input: string): string {
  return input
    .trim()
    .replace(/^\+/, "")
    .replace(/[\s\-()]/g, "");
}

/** Normaliza `@`/espacios: `@ mi.usuario ` → `mi.usuario`. */
export function normalizeSocialUsername(input: string): string {
  return input.replace(/@/g, "").replace(/\s+/g, "");
}

export function resolveLinkPreset(
  preset: LinkPresetId,
  input: string,
  storedWhatsappNumber?: string | null,
): LinkPresetResult {
  if (preset === "catalogo") {
    return { ok: true, link: { label: "Catálogo", url: "/catalogo" } };
  }

  if (preset === "whatsapp") {
    const stored = (storedWhatsappNumber ?? "").trim();
    const number = normalizeWhatsappNumber(stored.length > 0 ? stored : input);
    if (!whatsappNumberSchema.safeParse(number).success) {
      return { ok: false, reason: "LINK_WHATSAPP_NUMBER_INVALID" };
    }
    return { ok: true, link: { label: "WhatsApp", url: `https://wa.me/${number}` } };
  }

  const username = normalizeSocialUsername(input);
  if (!USERNAME_PATTERN.test(username)) {
    return { ok: false, reason: "LINK_USERNAME_INVALID" };
  }
  if (preset === "instagram") {
    return {
      ok: true,
      link: { label: "Instagram", url: `https://instagram.com/${username}` },
    };
  }
  if (preset === "facebook") {
    return {
      ok: true,
      link: { label: "Facebook", url: `https://facebook.com/${username}` },
    };
  }
  return {
    ok: true,
    link: { label: "TikTok", url: `https://www.tiktok.com/@${username}` },
  };
}
