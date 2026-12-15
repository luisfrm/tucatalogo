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

  it("mantiene el picker de los 5 temas", () => {
    expect(formSource).toContain('name="themeId"');
    expect(formSource).toContain("themes.map");
  });
});
