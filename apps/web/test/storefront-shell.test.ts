import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";

import type { StoreSummary } from "../app/lib/store-context";
import { StorefrontShell } from "../app/components/storefront-shell";
import shellSource from "../app/components/storefront-shell.tsx?raw";
import panelShellSource from "../app/components/panel/panel-shell.tsx?raw";
import productGallerySource from "../app/components/product-gallery.tsx?raw";

const baseStore: StoreSummary = {
  slug: "lushop",
  name: "LuShop",
  logoUrl: null,
  faviconUrl: null,
  appleTouchIconUrl: null,
  currency: "USD",
  hasWhatsapp: true,
  whatsappNumber: "584121234567",
  address: null,
  phone: null,
  bio: null,
};

function renderShell(
  store: StoreSummary,
  options: { path?: string; siteId?: string | null } = {},
): string {
  const router = createMemoryRouter(
    [
      {
        path: "/catalogo",
        element: createElement(StorefrontShell, {
          store,
          categories: [],
          mode: "light",
          siteId: options.siteId ?? null,
          children: createElement("p", null, "Contenido"),
        }),
      },
    ],
    { initialEntries: [options.path ?? "/catalogo"] },
  );
  return renderToStaticMarkup(createElement(RouterProvider, { router }));
}

function searchFormHtml(html: string): string {
  return html.match(/<form[^>]*role="search"[\s\S]*?<\/form>/)?.[0] ?? "";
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

describe("padding vertical de la barra de contacto y el header (#73)", () => {
  const contactInnerClass =
    "mx-auto flex w-full max-w-7xl items-center justify-between gap-2 px-4 py-3 text-xs text-text-muted sm:px-6";
  const headerInnerClass =
    "mx-auto flex w-full max-w-7xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:px-6";

  function classTokensWithPy(html: string): string[] {
    return [...html.matchAll(/class="([^"]*)"/g)]
      .map((match) => match[1])
      .filter((className) => /\bpy-/.test(className));
  }

  it("la barra de contacto usa py-3 sin variantes responsive y conserva el resto de clases", () => {
    const html = renderShell({
      ...baseStore,
      address: "Calle 1",
      phone: "+52 55 0000 0000",
    });
    expect(html).toContain(contactInnerClass);
    expect(shellSource).toContain(contactInnerClass);
    expect(shellSource).not.toContain("py-1.5");

    const contactClasses = classTokensWithPy(html).filter((className) =>
      className.includes("text-text-muted"),
    );
    expect(contactClasses).toContain(contactInnerClass);
    for (const className of contactClasses) {
      expect(className).not.toMatch(/\b(sm|md|lg):py-/);
    }
  });

  it("el header usa py-3 sin variantes responsive y conserva el resto de clases", () => {
    const html = renderShell(baseStore);
    expect(html).toContain(headerInnerClass);
    expect(shellSource).toContain(headerInnerClass);
    expect(shellSource).not.toContain("py-2.5");

    const headerClasses = classTokensWithPy(html).filter((className) =>
      className.includes("gap-x-4"),
    );
    expect(headerClasses).toContain(headerInnerClass);
    for (const className of headerClasses) {
      expect(className).not.toMatch(/\b(sm|md|lg):py-/);
    }
  });

  it("no quedan py-1.5 ni py-2.5 en storefront-shell y el panel conserva los suyos", () => {
    expect(shellSource).not.toMatch(/\bpy-(1\.5|2\.5)\b/);
    expect(panelShellSource).toContain(
      "sticky top-0 z-30 border-b-[length:var(--border-width)] border-border bg-bg/95 px-4 py-2.5 backdrop-blur sm:px-6",
    );
    expect(productGallerySource.match(/px-3 py-1\.5 text-xs font-medium/g)).toHaveLength(2);
  });
});

describe("buscador del StorefrontShell con botón X para limpiar", () => {
  it("sin texto no muestra la X (solo la lupa)", () => {
    const form = searchFormHtml(renderShell(baseStore));
    expect(form).not.toContain("Limpiar búsqueda");
    expect(form).not.toContain("<button");
    expect(form.match(/<svg/g)?.length ?? 0).toBe(1);
    expect(form).toContain('type="search"');
    expect(form).toContain('name="q"');
  });

  it("con texto muestra la X accesible y sincroniza el valor con la URL", () => {
    const html = renderShell(baseStore, {
      path: "/catalogo?q=labial&category=ojos&maxPrice=4200&sort=price-desc&page=2&siteId=demo",
      siteId: "demo",
    });
    const form = searchFormHtml(html);
    const input = form.match(/<input[^>]*id="storefront-search"[^>]*>/)?.[0] ?? "";
    expect(input).toContain('value="labial"');
    expect(input).toContain("pr-12");
    expect(form).toContain('action="/catalogo"');
    expect(form).toContain('name="siteId" value="demo"');
    expect(form).toContain('name="maxPrice" value="4200"');

    const button = form.match(/<button[^>]*aria-label="Limpiar búsqueda"[^>]*>[\s\S]*?<\/button>/)?.[0] ?? "";
    expect(button).not.toBe("");
    expect(button).toContain('type="button"');
    expect(button).toContain("cursor-pointer");
    expect(button).toContain("focus-visible:ring-2");
    expect(button).toContain("focus-visible:ring-[var(--color-ring)]");
    expect(button).toContain("size-10");
    expect(button).toContain('aria-hidden="true"');
    expect(button).toContain('focusable="false"');
    expect(button).not.toContain('type="submit"');
  });

  it("la X usa useNavigate + clearCatalogSearchHref sin remontar el input", () => {
    expect(shellSource).toContain("useNavigate");
    expect(shellSource).toContain("clearCatalogSearchHref");
    expect(shellSource).toMatch(/navigate\([\s\S]*preventScrollReset: true/);
    expect(shellSource).toContain("onCatalogPage");
    expect(shellSource).not.toContain("key={currentQuery}");
    expect(shellSource).not.toContain("defaultValue={currentQuery}");
    expect(shellSource).toContain("useState(currentQuery)");
    expect(shellSource).toContain("searchInputRef.current?.focus()");
    expect(shellSource).not.toContain("window.location");
  });
});

describe("whatsappNumber en StorefrontShell (#96)", () => {
  it("el HTML del header y footer es idéntico con o sin whatsappNumber y no pinta el número", () => {
    const withoutWhatsapp = renderShell({
      ...baseStore,
      hasWhatsapp: false,
      whatsappNumber: null,
    } as StoreSummary);
    const withWhatsapp = renderShell({
      ...baseStore,
      hasWhatsapp: true,
      whatsappNumber: "584121234567",
    } as StoreSummary);

    expect(withWhatsapp).toBe(withoutWhatsapp);
    expect(withWhatsapp).not.toContain("584121234567");
  });
});
