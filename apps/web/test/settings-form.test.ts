import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  fetcherData: undefined as Record<string, unknown> | undefined,
}));

vi.mock("react-router", () => ({
  Form: ({ children, ...props }: Record<string, unknown>) =>
    createElement("form", props, children as React.ReactNode),
  Link: ({ children, to, ...props }: Record<string, unknown>) =>
    createElement(
      "a",
      { href: typeof to === "string" ? to : "#", ...props },
      children as React.ReactNode,
    ),
  useFetcher: () => ({
    data: mocks.fetcherData,
    state: "idle",
    Form: ({ children, ...props }: Record<string, unknown>) =>
      createElement("form", props, children as React.ReactNode),
  }),
  useNavigation: () => ({ state: "idle" }),
  useSubmit: () => vi.fn(),
  useNavigate: () => vi.fn(),
}));

vi.mock("@tucatalogo/ui", async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>;
  return {
    ...actual,
    ThemeSelector: () => createElement("div", { "data-theme-selector": "true" }),
  };
});

import { SettingsForm } from "../app/components/panel/settings-form";
import formSource from "../app/components/panel/settings-form.tsx?raw";
import settingsSource from "../app/routes/panel-admin/settings.tsx?raw";

const baseStore: {
  name: string;
  themeId: string;
  colorModeDefault: string;
  currency: string;
  whatsappNumber: string | null;
  whatsappMessageTemplate: string | null;
  address: string | null;
  phone: string | null;
  bio: string | null;
} = {
  name: "Tienda",
  themeId: "rose",
  colorModeDefault: "light",
  currency: "USD",
  whatsappNumber: null,
  whatsappMessageTemplate: null,
  address: null,
  phone: null,
  bio: null,
};

function renderSettings(overrides: Partial<typeof baseStore> = {}): string {
  return renderToStaticMarkup(
    createElement(SettingsForm as never, {
      store: { ...baseStore, ...overrides },
      themes: [],
    } as never),
  );
}

beforeEach(() => {
  mocks.fetcherData = undefined;
});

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

    // Two controlled @tucatalogo/ui Select components share the visible label
    // and expose distinct accessible names via aria-label, plus invalid/aria-describedby.
    expect(formSource).not.toContain("País del teléfono");
    expect(formSource).not.toContain("País de WhatsApp");
    expect(formSource).toContain('label="Código de país"');
    expect(formSource).toContain('aria-label="Código de país del teléfono"');
    expect(formSource).toContain('aria-label="Código de país de WhatsApp"');
    expect(formSource).toContain("value={phoneCountry}");
    expect(formSource).toContain("value={whatsappCountry}");
    expect(formSource).toContain("onValueChange={(value) => handlePhoneCountryChange");
    expect(formSource).toContain("onValueChange={(value) => handleWhatsappCountryChange");

    // Hidden inputs keep the same names and formats; visible inputs do not duplicate them.
    expect(formSource).toContain('<input type="hidden" name="phone"');
    expect(formSource).toContain('<input type="hidden" name="whatsappNumber"');
    expect(formSource).toContain("composePhone(phoneCountry, phoneLocal)");
    expect(formSource).toContain("composeWhatsappNumber(whatsappCountry, whatsappLocal)");

    // Hints keep explaining local vs "Otro" and the international example.
    expect(formSource).toContain("Otro");
    expect(formSource).toContain("+52 55 4820 9130");
    expect(formSource).toContain("Número local");
    expect(formSource).toContain("fieldErrors.whatsappNumber");
  });

  it("acota la columna «Código de país» a su contenido y deja el resto al número local", () => {
    expect(formSource).not.toContain("9rem");
    expect(formSource).not.toContain("grid-cols-[minmax(0,9rem)");

    const html = renderSettings();
    const countryGrids = html.match(/grid-cols-\[max-content_minmax\(0,1fr\)\]/g) ?? [];
    expect(countryGrids).toHaveLength(2);
  });

  it("compone los hidden inputs con país +58 y local 4141234567 sin cambiar el contrato", () => {
    const html = renderSettings({
      phone: "+58 4141234567",
      whatsappNumber: "584141234567",
    });

    expect(html).toContain('<input type="hidden" name="phone" value="+58 4141234567"/>');
    expect(html).toContain('<input type="hidden" name="whatsappNumber" value="584141234567"/>');
  });

  it("renders two visible «Código de país» labels with distinct combobox accessible names and hints", () => {
    const html = renderSettings();

    const codeLabels = html.match(/<label[^>]*>Código de país<\/label>/g) ?? [];
    expect(codeLabels).toHaveLength(2);
    expect(html).not.toContain("País del teléfono");
    expect(html).not.toContain("País de WhatsApp");
    expect(html).not.toContain("Venezuela");

    const phoneCombo = html.match(
      /<button[^>]*role="combobox"[^>]*aria-label="Código de país del teléfono"[^>]*>/,
    );
    expect(phoneCombo?.[0]).toBeTruthy();
    expect(phoneCombo?.[0]).toMatch(/aria-describedby="[^"]+-phone-hint"/);

    const whatsappCombo = html.match(
      /<button[^>]*role="combobox"[^>]*aria-label="Código de país de WhatsApp"[^>]*>/,
    );
    expect(whatsappCombo?.[0]).toBeTruthy();
    expect(whatsappCombo?.[0]).toMatch(/aria-describedby="[^"]+-whatsapp-hint"/);

    expect(html).toContain('<input type="hidden" name="phone" value=""/>');
    expect(html).toContain('<input type="hidden" name="whatsappNumber" value=""/>');
  });

  it("wires aria-invalid and error aria-describedby onto both combobox triggers on validation error", () => {
    mocks.fetcherData = {
      ok: false,
      intent: "save-store",
      code: "VALIDATION_ERROR",
      status: 400,
      fieldErrors: {
        phone: "Teléfono inválido.",
        whatsappNumber: "WhatsApp inválido.",
      },
    };

    const html = renderSettings();

    const phoneCombo = html.match(
      /<button[^>]*role="combobox"[^>]*aria-label="Código de país del teléfono"[^>]*>/,
    );
    expect(phoneCombo?.[0]).toContain('aria-invalid="true"');
    expect(phoneCombo?.[0]).toMatch(/aria-describedby="[^"]+-phone-error"/);

    const whatsappCombo = html.match(
      /<button[^>]*role="combobox"[^>]*aria-label="Código de país de WhatsApp"[^>]*>/,
    );
    expect(whatsappCombo?.[0]).toContain('aria-invalid="true"');
    expect(whatsappCombo?.[0]).toMatch(/aria-describedby="[^"]+-whatsapp-error"/);
  });

  it("preserves non-listed prefixes under «Otro» without altering stored values", () => {
    const html = renderSettings({
      phone: "+52 55 4820 9130",
      whatsappNumber: "525548209130",
    });

    expect(html).toContain('<input type="hidden" name="phone" value="+52 55 4820 9130"/>');
    expect(html).toContain('<input type="hidden" name="whatsappNumber" value="525548209130"/>');
    expect(html).toContain('placeholder="+52 55 4820 9130"');
    expect(html).toContain('placeholder="584141234567"');
  });
});
