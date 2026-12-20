import { describe, expect, it } from "vitest";

import {
  DEFAULT_PHONE_COUNTRY,
  OTHER_PHONE_COUNTRY,
  PHONE_COUNTRIES,
  PHONE_COUNTRY_OPTIONS,
  composePhone,
  composeWhatsappNumber,
  parseStoredPhone,
  parseStoredWhatsapp,
} from "../app/lib/phone-countries";

describe("selector de país para Teléfono y WhatsApp", () => {
  it("exposes prefix-only labels and «Otro», defaulting to Venezuela", () => {
    expect(PHONE_COUNTRY_OPTIONS.map((option) => option.value)).toEqual([
      "VE",
      "ES",
      "CO",
      "AR",
      "US",
      "OTHER",
    ]);
    expect(PHONE_COUNTRY_OPTIONS.map((option) => option.label)).toEqual([
      "+58",
      "+34",
      "+57",
      "+54",
      "+1",
      "Otro",
    ]);
    for (const countryName of ["Venezuela", "España", "Colombia", "Argentina", "Estados Unidos"]) {
      for (const option of PHONE_COUNTRY_OPTIONS) {
        expect(option.label).not.toContain(countryName);
      }
    }
    expect(PHONE_COUNTRIES).toEqual([
      { id: "VE", code: "58" },
      { id: "ES", code: "34" },
      { id: "CO", code: "57" },
      { id: "AR", code: "54" },
      { id: "US", code: "1" },
    ]);
    expect(DEFAULT_PHONE_COUNTRY).toBe("VE");
    expect(OTHER_PHONE_COUNTRY).toBe("OTHER");
  });

  it("compone WhatsApp como E.164 sin + y Teléfono como +<código> <local>", () => {
    expect(composeWhatsappNumber("VE", "4141234567")).toBe("584141234567");
    expect(composeWhatsappNumber("AR", "91123456789")).toBe("5491123456789");
    expect(composePhone("VE", "4141234567")).toBe("+58 4141234567");
    expect(composePhone("ES", "612345678")).toBe("+34 612345678");
  });

  it("con «Otro» mantiene el valor internacional completo y con local vacío compone vacío", () => {
    expect(composeWhatsappNumber("OTHER", "525548209130")).toBe("525548209130");
    expect(composePhone("OTHER", "+52 55 4820 9130")).toBe("+52 55 4820 9130");
    expect(composeWhatsappNumber("VE", "")).toBe("");
    expect(composePhone("ES", "   ")).toBe("");
  });

  it("vacío arranca en Venezuela con local vacío", () => {
    expect(parseStoredPhone(null)).toEqual({ country: "VE", local: "" });
    expect(parseStoredPhone("")).toEqual({ country: "VE", local: "" });
    expect(parseStoredPhone("   ")).toEqual({ country: "VE", local: "" });
    expect(parseStoredWhatsapp(null)).toEqual({ country: "VE", local: "" });
    expect(parseStoredWhatsapp("")).toEqual({ country: "VE", local: "" });
  });

  it("separa país y local al cargar Teléfono (+código con o sin espacio)", () => {
    expect(parseStoredPhone("+58 4141234567")).toEqual({
      country: "VE",
      local: "4141234567",
    });
    expect(parseStoredPhone("+34 612345678")).toEqual({
      country: "ES",
      local: "612345678",
    });
    expect(parseStoredPhone("+34612345678")).toEqual({
      country: "ES",
      local: "612345678",
    });
    expect(parseStoredPhone("+57 3001234567")).toEqual({
      country: "CO",
      local: "3001234567",
    });
    expect(parseStoredPhone("+54 91123456789")).toEqual({
      country: "AR",
      local: "91123456789",
    });
    expect(parseStoredPhone("+1 4155551234")).toEqual({
      country: "US",
      local: "4155551234",
    });
  });

  it("separa país y local al cargar WhatsApp (dígitos que empiezan por el código)", () => {
    expect(parseStoredWhatsapp("584141234567")).toEqual({
      country: "VE",
      local: "4141234567",
    });
    expect(parseStoredWhatsapp("34612345678")).toEqual({
      country: "ES",
      local: "612345678",
    });
    expect(parseStoredWhatsapp("573001234567")).toEqual({
      country: "CO",
      local: "3001234567",
    });
    expect(parseStoredWhatsapp("5491123456789")).toEqual({
      country: "AR",
      local: "91123456789",
    });
    expect(parseStoredWhatsapp("14155551234")).toEqual({
      country: "US",
      local: "4155551234",
    });
  });

  it("prefijo no listado preselecciona «Otro» y conserva el valor completo intacto", () => {
    expect(parseStoredPhone("+52 55 4820 9130")).toEqual({
      country: "OTHER",
      local: "+52 55 4820 9130",
    });
    expect(parseStoredWhatsapp("525548209130")).toEqual({
      country: "OTHER",
      local: "525548209130",
    });
    expect(parseStoredPhone("525548209130")).toEqual({
      country: "OTHER",
      local: "525548209130",
    });
  });
});
