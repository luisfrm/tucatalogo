import type { PanelStore } from "@tucatalogo/types";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";

import { Linktree } from "../app/components/linktree";
import { LogoUploader } from "../app/components/panel/image-uploaders";
import { PanelShell } from "../app/components/panel/panel-shell";
import { StorefrontShell } from "../app/components/storefront-shell";
import type { StoreSummary } from "../app/lib/store-context";

const logoUrl = "https://bucket.example.com/logo.webp";

const storefrontStore: StoreSummary = {
  slug: "luna",
  name: "Tienda Luna",
  logoUrl,
  faviconUrl: null,
  appleTouchIconUrl: null,
  currency: "USD",
  hasWhatsapp: true,
  whatsappNumber: "584121234567",
  address: null,
  phone: null,
  bio: null,
};

const panelStore: PanelStore = {
  id: "store-1",
  slug: "luna",
  name: "Luna",
  status: "active",
  suspendedBy: null,
  suspendedReason: null,
  suspendedAt: null,
  themeId: "rose",
  address: null,
  phone: null,
  bio: null,
  colorModeDefault: "light",
  currency: "USD",
  whatsappNumber: null,
  whatsappMessageTemplate: null,
  logoKey: null,
  logoUrl,
  faviconKey: null,
  faviconUrl: null,
  appleTouchIconKey: null,
  appleTouchIconUrl: null,
  plan: "mvp",
  owner: { id: "owner-1", email: "owner@example.com", name: "Dueña" },
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

function renderInRouter(path: string, element: ReturnType<typeof createElement>): string {
  const router = createMemoryRouter([{ path: "*", element }], { initialEntries: [path] });
  return renderToStaticMarkup(createElement(RouterProvider, { router }));
}

function renderStorefrontShell(store: StoreSummary): string {
  return renderInRouter(
    "/catalogo",
    createElement(StorefrontShell, {
      store,
      categories: [],
      mode: "light",
      siteId: null,
      children: createElement("p", null, "Contenido"),
    }),
  );
}

function renderPanelShell(store: PanelStore): string {
  return renderInRouter(
    "/panel-admin",
    createElement(PanelShell, {
      store,
      user: { name: "Dueña", email: "owner@example.com" },
      role: "owner",
      mode: "light",
      siteId: null,
      children: createElement("p", null, "Panel"),
    }),
  );
}

function renderLogoUploader(currentLogoUrl: string | null): string {
  return renderInRouter(
    "/panel-admin/ajustes",
    createElement(LogoUploader, { currentLogoUrl }),
  );
}

function logoImgTag(html: string, context = "html"): string {
  const tag = html.match(/<img[^>]*>/)?.[0] ?? "";
  expect(tag, `no se encontró <img> en ${context}`).not.toBe("");
  return tag;
}

function classNameOf(tag: string): string {
  return tag.match(/class="([^"]*)"/)?.[1] ?? "";
}

function assertNoBorderClasses(tag: string, context: string): void {
  const classes = classNameOf(tag).split(/\s+/).filter(Boolean);
  for (const token of classes) {
    const base = token.slice(token.lastIndexOf(":") + 1);
    expect(base, `${context}: clase ${token} prohibida en el logo`).not.toMatch(
      /^(border|ring|outline)(-|$)/,
    );
  }
}

function assertKeeps(className: string, expected: string[], context: string): void {
  for (const token of expected) {
    expect(className.split(/\s+/), `${context}: falta ${token}`).toContain(token);
  }
}

function splitHeaderFooter(html: string): { header: string; footer: string } {
  const header = html.match(/<header[\s\S]*?<\/header>/)?.[0] ?? "";
  const footer = html.match(/<footer[\s\S]*?<\/footer>/)?.[0] ?? "";
  return { header, footer };
}

describe("logo de la tienda sin borde (#70)", () => {
  it("cabecera del storefront conserva tamaño, radio y object-cover sin borde", () => {
    const { header } = splitHeaderFooter(renderStorefrontShell(storefrontStore));
    const tag = logoImgTag(header, "cabecera");
    expect(tag).toContain(`src="${logoUrl}"`);
    expect(tag).toContain('width="40"');
    expect(tag).toContain('height="40"');
    assertNoBorderClasses(tag, "cabecera");
    assertKeeps(
      classNameOf(tag),
      [
        "size-9",
        "shrink-0",
        "rounded-[var(--radius-md)]",
        "object-cover",
        "sm:size-10",
      ],
      "cabecera",
    );
  });

  it("footer del storefront conserva tamaño, radio y object-cover sin borde", () => {
    const { footer } = splitHeaderFooter(renderStorefrontShell(storefrontStore));
    const tag = logoImgTag(footer, "footer");
    expect(tag).toContain(`src="${logoUrl}"`);
    assertNoBorderClasses(tag, "footer");
    assertKeeps(
      classNameOf(tag),
      ["size-10", "shrink-0", "rounded-[var(--radius-md)]", "object-cover"],
      "footer",
    );
  });

  it("sin logo el storefront no pinta <img> y conserva el nombre", () => {
    const { header, footer } = splitHeaderFooter(
      renderStorefrontShell({ ...storefrontStore, logoUrl: null }),
    );
    expect(header).not.toContain("<img");
    expect(footer).not.toContain("<img");
    expect(header).toContain("Tienda Luna");
    expect(footer).toContain("Tienda Luna");
  });

  it("linktree conserva rounded-full, sombra y size-24 sin borde", () => {
    const html = renderInRouter(
      "/",
      createElement(Linktree, {
        store: { name: "Tienda Luna", logoUrl, bio: null },
        siteId: null,
        links: [],
      }),
    );
    const tag = logoImgTag(html, "linktree");
    expect(tag).toContain(`src="${logoUrl}"`);
    assertNoBorderClasses(tag, "linktree");
    assertKeeps(
      classNameOf(tag),
      [
        "size-24",
        "shrink-0",
        "rounded-full",
        "object-cover",
        "shadow-[var(--shadow-md)]",
      ],
      "linktree",
    );
  });

  it("linktree sin logo no pinta <img> y conserva el nombre", () => {
    const html = renderInRouter(
      "/",
      createElement(Linktree, {
        store: { name: "Solo Nombre", logoUrl: null, bio: null },
        siteId: null,
        links: [],
      }),
    );
    expect(html).not.toContain("<img");
    expect(html).toContain("Solo Nombre");
  });

  it("sidebar del panel conserva rounded-full y size-9 sin borde", () => {
    const html = renderPanelShell(panelStore);
    const aside = html.match(/<aside[\s\S]*?<\/aside>/)?.[0] ?? "";
    const tag = logoImgTag(aside, "sidebar del panel");
    expect(tag).toContain(`src="${logoUrl}"`);
    assertNoBorderClasses(tag, "sidebar del panel");
    assertKeeps(
      classNameOf(tag),
      ["size-9", "shrink-0", "rounded-full", "object-cover"],
      "sidebar del panel",
    );
  });

  it("sidebar del panel sin logo no pinta <img> y mantiene el placeholder con inicial", () => {
    const aside =
      renderPanelShell({ ...panelStore, logoUrl: null }).match(/<aside[\s\S]*?<\/aside>/)?.[0] ??
      "";
    expect(aside).not.toContain("<img");
    expect(aside).toContain(">L<");
    expect(aside).toContain("bg-[var(--color-primary-subtle)]");
  });

  it("LogoUploader conserva rounded-full, size-16 y bg-surface-2 sin borde con logo actual", () => {
    const html = renderLogoUploader(logoUrl);
    const tag = logoImgTag(html, "LogoUploader");
    expect(tag).toContain(`src="${logoUrl}"`);
    assertNoBorderClasses(tag, "LogoUploader");
    assertKeeps(
      classNameOf(tag),
      ["size-16", "rounded-full", "bg-surface-2", "object-cover"],
      "LogoUploader",
    );
    expect(html).not.toContain("Sin logo");
  });

  it("LogoUploader sin logo mantiene el placeholder con borde discontinuo", () => {
    const html = renderLogoUploader(null);
    expect(html).not.toContain("<img");
    expect(html).toContain("Sin logo");
    const placeholder = html.match(/<span[^>]*>Sin logo<\/span>/)?.[0] ?? "";
    expect(placeholder).toContain("border-dashed");
    expect(placeholder).toContain("border-border-strong");
  });

  it("ningún <img> de logoUrl en apps/web/app lleva clases border, ring ni outline", () => {
    const sources = import.meta.glob<string>("../app/**/*.{tsx,ts}", {
      query: "?raw",
      import: "default",
      eager: true,
    });
    const offenders: string[] = [];
    for (const [file, source] of Object.entries(sources)) {
      for (const match of source.matchAll(/<img\b[\s\S]*?\/?>/g)) {
        const tag = match[0];
        if (!/logoUrl/.test(tag)) continue;
        const className = tag.match(/className="([^"]*)"/)?.[1] ?? "";
        for (const token of className.split(/\s+/).filter(Boolean)) {
          const base = token.slice(token.lastIndexOf(":") + 1);
          if (/^(border|ring|outline)(-|$)/.test(base)) {
            offenders.push(`${file}: ${token}`);
          }
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});
