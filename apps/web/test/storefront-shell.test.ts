import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";

import type { StoreSummary } from "../app/lib/store-context";
import { StorefrontShell } from "../app/components/storefront-shell";

const baseStore: StoreSummary = {
  slug: "lushop",
  name: "LuShop",
  logoUrl: null,
  currency: "USD",
  hasWhatsapp: true,
  address: null,
  phone: null,
  bio: null,
};

function renderShell(store: StoreSummary): string {
  const router = createMemoryRouter(
    [
      {
        path: "/catalogo",
        element: createElement(StorefrontShell, {
          store,
          categories: [],
          mode: "light",
          siteId: null,
          children: createElement("p", null, "Contenido"),
        }),
      },
    ],
    { initialEntries: ["/catalogo"] },
  );
  return renderToStaticMarkup(createElement(RouterProvider, { router }));
}

describe("barra de contacto del StorefrontShell", () => {
  it("no renderiza la región de contacto si la tienda no tiene dirección ni teléfono", () => {
    const html = renderShell(baseStore);
    expect(html).not.toContain("Contacto de la tienda");
    expect(html).not.toContain('role="region"');
  });

  it("renderiza la barra con la dirección y el teléfono guardados", () => {
    const html = renderShell({
      ...baseStore,
      address: "Av. Álvaro Obregón 185, Col. Roma Norte, CDMX",
      phone: "+52 55 4820 9130",
    });
    expect(html).toContain('role="region"');
    expect(html).toContain('aria-label="Contacto de la tienda"');
    expect(html).toContain("Av. Álvaro Obregón 185, Col. Roma Norte, CDMX");
    expect(html).toContain("+52 55 4820 9130");
  });
});
