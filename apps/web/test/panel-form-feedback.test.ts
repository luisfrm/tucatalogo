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

import { ProductForm } from "../app/components/panel/product-form";
import { SettingsForm } from "../app/components/panel/settings-form";

const product = {
  id: "prod-1",
  name: "Sandalias",
  slug: "sandalias",
  description: null,
  priceMinor: 4990,
  currency: "USD",
  categoryId: null,
  isActive: true,
};

const store = {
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

function count(text: string, needle: string): number {
  return text.split(needle).length - 1;
}

function renderProductEdit(): string {
  return renderToStaticMarkup(
    createElement(ProductForm as never, {
      mode: "edit",
      product,
      categories: [],
      currency: "USD",
    } as never),
  );
}

function renderSettings(): string {
  return renderToStaticMarkup(
    createElement(SettingsForm as never, {
      store,
      themes: [],
    } as never),
  );
}

beforeEach(() => {
  mocks.fetcherData = undefined;
});

describe("feedback de formularios del panel sin copy duplicado", () => {
  it("edición de producto muestra el error una sola vez (alerta inline + fieldErrors)", () => {
    mocks.fetcherData = {
      ok: false,
      intent: "product-edit",
      code: "VALIDATION_ERROR",
      status: 400,
      fieldErrors: { name: "Escribe el nombre del producto" },
    };

    const html = renderProductEdit();

    expect(count(html, "Revisa los datos del formulario.")).toBe(1);
    expect(count(html, "Escribe el nombre del producto")).toBe(1);
  });

  it("edición de producto muestra el éxito una sola vez por code", () => {
    mocks.fetcherData = { ok: true, intent: "product-edit", code: "product-updated" };

    const html = renderProductEdit();

    expect(count(html, "Producto actualizado.")).toBe(1);
    expect(html).not.toContain("Revisa los datos del formulario.");
  });

  it("ajustes muestra el error de save-store una sola vez (alerta inline + fieldErrors)", () => {
    mocks.fetcherData = {
      ok: false,
      intent: "save-store",
      code: "VALIDATION_ERROR",
      status: 400,
      fieldErrors: { bio: "La bio es demasiado larga" },
    };

    const html = renderSettings();

    expect(count(html, "Revisa los datos del formulario.")).toBe(1);
    expect(count(html, "La bio es demasiado larga")).toBe(1);
  });

  it("ajustes muestra el éxito una sola vez por code", () => {
    mocks.fetcherData = { ok: true, intent: "save-store", code: "store-saved" };

    const html = renderSettings();

    expect(count(html, "Datos de la tienda guardados.")).toBe(1);
    expect(html).not.toContain("Revisa los datos del formulario.");
  });
});
