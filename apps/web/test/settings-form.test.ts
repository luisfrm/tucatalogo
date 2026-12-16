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
});
