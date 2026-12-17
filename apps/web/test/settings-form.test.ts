import { describe, expect, it } from "vitest";

import formSource from "../app/components/panel/settings-form.tsx?raw";
import settingsSource from "../app/routes/panel-admin/settings.tsx?raw";

describe("ajustes del panel sin color de tienda", () => {
  it("no muestra control ni texto de color principal", () => {
    expect(formSource).not.toContain('name="primaryColor"');
    expect(formSource).not.toContain('type="color"');
    expect(formSource).not.toMatch(/color principal/i);
    expect(formSource).not.toContain("store.primaryColor");
  });

  it("el action no envía primaryColor al API", () => {
    expect(settingsSource).not.toContain("primaryColor");
  });

  it("usa el selector reutilizable de los 5 temas y conserva el error de themeId", () => {
    expect(formSource).toContain("ThemeSelector");
    expect(formSource).toContain('name="themeId"');
    expect(formSource).toContain("themes={themes}");
    expect(formSource).toContain("fieldErrors.themeId");
    expect(formSource).not.toContain("themes.map");
  });

  it("incluye la bio de la home linktree con su límite y error de campo", () => {
    expect(formSource).toContain('name="bio"');
    expect(formSource).toContain("maxLength={300}");
    expect(formSource).toContain("fieldErrors.bio");
    expect(formSource).toContain("Bio de la página de inicio");
  });

  it("incluye Dirección y Teléfono opcionales con sus límites y error de campo", () => {
    expect(formSource).toContain('name="address"');
    expect(formSource).toContain("maxLength={160}");
    expect(formSource).toContain("fieldErrors.address");
    expect(formSource).toContain('name="phone"');
    expect(formSource).toContain("maxLength={30}");
    expect(formSource).toContain("fieldErrors.phone");
    expect(formSource).toContain("+52 55 4820 9130");
  });

  it("Teléfono y WhatsApp usan selector de país + número local y componen los mismos campos", () => {
    expect(formSource).toContain('from "~/lib/phone-countries"');
    expect(formSource).toContain("PHONE_COUNTRY_OPTIONS");
    expect(formSource).toContain("parseStoredPhone");
    expect(formSource).toContain("parseStoredWhatsapp");
    expect(formSource).toContain("composePhone");
    expect(formSource).toContain("composeWhatsappNumber");

    // Dos Select de @tucatalogo/ui controlados con label accesible, invalid y aria-describedby.
    expect(formSource).toContain("País del teléfono");
    expect(formSource).toContain("País de WhatsApp");
    expect(formSource).toContain("value={phoneCountry}");
    expect(formSource).toContain("value={whatsappCountry}");
    expect(formSource).toContain("onValueChange={(value) => handlePhoneCountryChange");
    expect(formSource).toContain("onValueChange={(value) => handleWhatsappCountryChange");

    // Hidden inputs con los mismos nombres y formatos actuales; el input visible no los duplica.
    expect(formSource).toContain('<input type="hidden" name="phone"');
    expect(formSource).toContain('<input type="hidden" name="whatsappNumber"');
    expect(formSource).toContain("composePhone(phoneCountry, phoneLocal)");
    expect(formSource).toContain("composeWhatsappNumber(whatsappCountry, whatsappLocal)");

    // Hints explican local vs «Otro» y el ejemplo internacional se conserva.
    expect(formSource).toContain("Otro");
    expect(formSource).toContain("+52 55 4820 9130");
    expect(formSource).toContain("Número local");
    expect(formSource).toContain("fieldErrors.whatsappNumber");
  });
});
