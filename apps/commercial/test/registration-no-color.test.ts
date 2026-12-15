import { describe, expect, it } from "vitest";

import { parseSignupDraft } from "../app/features/signup/draft";
import picker from "../app/features/signup/theme-picker.tsx?raw";
import preview from "../app/components/real-storefront-preview.tsx?raw";
import home from "../app/routes/home.tsx?raw";
import registro from "../app/routes/registro.tsx?raw";
import root from "../app/root.tsx?raw";

describe("registro y landing sin color principal customizable", () => {
  it("el paso de tema no ofrece selector de color", () => {
    expect(picker).not.toContain('name="primaryColor"');
    expect(picker).not.toContain('type="color"');
    expect(picker).not.toMatch(/Color principal/i);
    expect(picker).not.toContain("onPrimaryColorChange");
  });

  it("el POST de registro no incluye primaryColor", () => {
    expect(registro).not.toContain("primaryColor");
  });

  it("la preview usa tokens estáticos del tema", () => {
    expect(preview).not.toContain("primaryColor");
    expect(preview).not.toContain("applyPrimaryColor");
    expect(root).not.toContain("primaryColor");
  });

  it("la home no promete personalizar el color principal", () => {
    expect(home).not.toMatch(/Personaliza el color principal/i);
    expect(home).not.toMatch(/tu color de marca/i);
    expect(home).not.toMatch(/el color de marca/i);
  });

  it("ignora un borrador legado con primaryColor sin romper el flujo", () => {
    const legacy = JSON.stringify({
      name: "Ana",
      email: "ana@example.test",
      storeName: "Tienda Ana",
      slug: "tienda-ana",
      currency: "USD",
      themeId: "rose",
      primaryColor: "#C09299",
    });
    const parsed = parseSignupDraft(legacy);
    expect(parsed).toEqual({
      name: "Ana",
      email: "ana@example.test",
      storeName: "Tienda Ana",
      slug: "tienda-ana",
      currency: "USD",
      themeId: "rose",
    });
    expect(parsed).not.toHaveProperty("primaryColor");
    expect(parseSignupDraft("{roto")).toBeNull();
    expect(parseSignupDraft("null")).toBeNull();
  });
});
