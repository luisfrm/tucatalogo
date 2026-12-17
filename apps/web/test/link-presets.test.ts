import { resolveErrorCopy } from "@tucatalogo/shared";
import { storeLinkCreateSchema } from "@tucatalogo/types";
import { describe, expect, it } from "vitest";

import {
  CLEAR_LINK_PRESET,
  LINK_PRESETS,
  normalizeSocialUsername,
  normalizeWhatsappNumber,
  resolveLinkPreset,
} from "../app/lib/link-presets";

describe("presets de enlaces (/panel-admin/enlaces)", () => {
  it("expone Catálogo, WhatsApp, Instagram, Facebook, TikTok y el botón Otro", () => {
    expect(LINK_PRESETS.map((preset) => preset.label)).toEqual([
      "Catálogo",
      "WhatsApp",
      "Instagram",
      "Facebook",
      "TikTok",
    ]);
    expect(LINK_PRESETS.map((preset) => preset.id)).toEqual([
      "catalogo",
      "whatsapp",
      "instagram",
      "facebook",
      "tiktok",
    ]);
    expect(CLEAR_LINK_PRESET).toEqual({ id: "otro", label: "Otro" });
  });

  it("Catálogo rellena label «Catálogo» y url /catalogo sin pedir datos", () => {
    expect(resolveLinkPreset("catalogo", "")).toEqual({
      ok: true,
      link: { label: "Catálogo", url: "/catalogo" },
    });
  });

  it("WhatsApp usa el whatsappNumber de Ajustes cuando existe e ignora el input", () => {
    expect(resolveLinkPreset("whatsapp", "12345", "584121234567")).toEqual({
      ok: true,
      link: { label: "WhatsApp", url: "https://wa.me/584121234567" },
    });
  });

  it("WhatsApp sin whatsappNumber guardado usa el número introducido normalizado", () => {
    expect(normalizeWhatsappNumber(" +58 412-123 4567 ")).toBe("584121234567");
    expect(resolveLinkPreset("whatsapp", "+58 412-123 4567", null)).toEqual({
      ok: true,
      link: { label: "WhatsApp", url: "https://wa.me/584121234567" },
    });
    expect(resolveLinkPreset("whatsapp", "584121234567", "")).toEqual({
      ok: true,
      link: { label: "WhatsApp", url: "https://wa.me/584121234567" },
    });
  });

  it("WhatsApp rechaza números cortos o no numéricos con reason del mapa único", () => {
    for (const input of ["12345", "", "58412abc567", "+1234567", "1234567890123456"]) {
      expect(resolveLinkPreset("whatsapp", input, null), input).toEqual({
        ok: false,
        reason: "LINK_WHATSAPP_NUMBER_INVALID",
      });
    }
    const copy = resolveErrorCopy({ app: "web", reason: "LINK_WHATSAPP_NUMBER_INVALID" });
    expect(copy).toContain("WhatsApp");
    expect(copy).not.toBe("No pudimos completar la acción. Inténtalo de nuevo.");
  });

  it("Instagram, Facebook y TikTok normalizan @ y espacios y generan la URL exacta", () => {
    expect(normalizeSocialUsername("@ mi.usuario ")).toBe("mi.usuario");
    expect(resolveLinkPreset("instagram", "@ mi.usuario ")).toEqual({
      ok: true,
      link: { label: "Instagram", url: "https://instagram.com/mi.usuario" },
    });
    expect(resolveLinkPreset("facebook", "  mi.usuario")).toEqual({
      ok: true,
      link: { label: "Facebook", url: "https://facebook.com/mi.usuario" },
    });
    expect(resolveLinkPreset("tiktok", "@mi.usuario ")).toEqual({
      ok: true,
      link: { label: "TikTok", url: "https://www.tiktok.com/@mi.usuario" },
    });
  });

  it("usuario vacío, solo @ o con caracteres inválidos devuelve LINK_USERNAME_INVALID", () => {
    for (const input of ["", "   ", "@", "@ @", "mi/usuario", "ñoño", "mi-usuario"]) {
      for (const preset of ["instagram", "facebook", "tiktok"] as const) {
        expect(resolveLinkPreset(preset, input), `${preset}:${input}`).toEqual({
          ok: false,
          reason: "LINK_USERNAME_INVALID",
        });
      }
    }
    const copy = resolveErrorCopy({ app: "web", reason: "LINK_USERNAME_INVALID" });
    expect(copy.length).toBeGreaterThan(0);
    expect(copy).not.toBe("No pudimos completar la acción. Inténtalo de nuevo.");
  });

  it("todas las URLs generadas pasan el schema de alta existente", () => {
    const results = [
      resolveLinkPreset("catalogo", ""),
      resolveLinkPreset("whatsapp", "584121234567", null),
      resolveLinkPreset("whatsapp", "", "584121234567"),
      resolveLinkPreset("instagram", "@mi.usuario"),
      resolveLinkPreset("facebook", "@mi.usuario"),
      resolveLinkPreset("tiktok", "@mi.usuario"),
    ];
    for (const result of results) {
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(storeLinkCreateSchema.safeParse(result.link).success).toBe(true);
      }
    }
  });

  it("el enlace personalizado sigue rechazando esquemas peligrosos", () => {
    for (const url of [
      "javascript:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "mailto:hola@example.com",
      "//evil.com",
      "/\\evil.com",
      "sin-esquema",
    ]) {
      expect(storeLinkCreateSchema.safeParse({ label: "Malo", url }).success, url).toBe(false);
    }
  });
});
