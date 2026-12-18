import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  listPublicStoreLinks: vi.fn(),
  resolveStoreQuery: vi.fn(),
  throwApiFailure: vi.fn(),
}));

vi.mock("@tucatalogo/api-client", () => ({
  listPublicStoreLinks: mocks.listPublicStoreLinks,
}));

vi.mock("~/lib/runtime.server", () => ({
  fetchPublicStoreOrNull: vi.fn(),
  notFound: vi.fn(() => {
    throw new Error("not-found");
  }),
  resolveStoreQuery: mocks.resolveStoreQuery,
  throwApiFailure: mocks.throwApiFailure,
}));

import { Linktree, type LinktreeProps } from "../app/components/linktree";
import { orderStoreLinks, resolveLinktreeHref } from "../app/lib/home";
import { loader, meta } from "../app/routes/home";

function renderLinktree(props: LinktreeProps): string {
  const router = createMemoryRouter([{ path: "*", element: createElement(Linktree, props) }], {
    initialEntries: ["/"],
  });
  return renderToStaticMarkup(createElement(RouterProvider, { router }));
}

describe("enlaces de la home linktree", () => {
  it("acepta http/https externas y rutas internas, y rechaza esquemas peligrosos", () => {
    expect(resolveLinktreeHref("https://example.com/tienda", "demo")).toEqual({
      href: "https://example.com/tienda",
      external: true,
    });
    expect(resolveLinktreeHref("http://example.com", null)).toEqual({
      href: "http://example.com",
      external: true,
    });
    expect(resolveLinktreeHref("/catalogo", null)).toEqual({
      href: "/catalogo",
      external: false,
    });
    expect(resolveLinktreeHref("/catalogo", "demo")).toEqual({
      href: "/catalogo?siteId=demo",
      external: false,
    });
    expect(resolveLinktreeHref("/catalogo?category=ojos#top", "demo")).toEqual({
      href: "/catalogo?category=ojos&siteId=demo#top",
      external: false,
    });
    expect(resolveLinktreeHref("/catalogo?siteId=otra", "demo")).toEqual({
      href: "/catalogo?siteId=otra",
      external: false,
    });

    for (const unsafe of [
      "javascript:alert(1)",
      "JAVASCRIPT:alert(1)",
      "data:text/html,<h1>x</h1>",
      "mailto:hola@example.com",
      "//evil.com/x",
      "/\\evil.com",
      "example.com",
      "",
      "   ",
    ]) {
      expect(resolveLinktreeHref(unsafe, "demo"), unsafe).toBeNull();
    }
  });

  it("ordena por sortOrder de forma estable", () => {
    const links = [
      { id: "c", label: "C", url: "/c", sortOrder: 2 },
      { id: "a", label: "A", url: "/a", sortOrder: 0 },
      { id: "b1", label: "B1", url: "/b1", sortOrder: 1 },
      { id: "b2", label: "B2", url: "/b2", sortOrder: 1 },
    ];
    expect(orderStoreLinks(links).map((link) => link.id)).toEqual([
      "a",
      "b1",
      "b2",
      "c",
    ]);
    expect(links.map((link) => link.id)).toEqual(["c", "a", "b1", "b2"]);
  });
});

describe("componente Linktree", () => {
  const baseStore = {
    name: "Zapatería Luna",
    logoUrl: "https://bucket.example.com/logo.webp",
    bio: "Zapatos hechos a mano en Bogotá.",
  };

  it("pinta logo, nombre, bio y botones apilados en orden con URLs seguras", () => {
    const html = renderLinktree({
      store: baseStore,
      siteId: "demo",
      links: [
        { id: "2", label: "Instagram", url: "https://instagram.com/luna", sortOrder: 20 },
        { id: "1", label: "Catálogo", url: "/catalogo", sortOrder: 10 },
      ],
    });

    expect(html).toContain("Zapatería Luna");
    expect(html).toContain("Zapatos hechos a mano en Bogotá.");
    expect(html).toContain("https://bucket.example.com/logo.webp");
    expect(html).toContain("var(--bg-home)");
    expect(html.indexOf("Catálogo")).toBeLessThan(html.indexOf("Instagram"));

    const anchors = html.match(/<a [^>]*>/g) ?? [];
    expect(anchors).toHaveLength(2);
    const catalogAnchor = anchors.find((anchor) => anchor.includes('href="/catalogo'));
    const instagramAnchor = anchors.find((anchor) => anchor.includes("instagram.com"));
    expect(catalogAnchor).toBeTruthy();
    expect(instagramAnchor).toBeTruthy();
    expect(catalogAnchor).toContain('href="/catalogo?siteId=demo"');
    expect(catalogAnchor).not.toContain('target="_blank"');
    expect(instagramAnchor).toContain('href="https://instagram.com/luna"');
    expect(instagramAnchor).toContain('target="_blank"');
    expect(instagramAnchor).toContain("noopener");
    expect(instagramAnchor).toContain("noreferrer");
    expect(instagramAnchor).toMatch(/w-full/);
  });

  it("sin logo ni bio no inventa placeholders", () => {
    const html = renderLinktree({
      store: { name: "Solo Nombre", logoUrl: null, bio: null },
      siteId: null,
      links: [],
    });

    expect(html).toContain("Solo Nombre");
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<nav");
    expect(html).not.toMatch(/sin bio|añade una bio|sin descripción/i);
  });

  it("ocupa el viewport con altura fija y sin scroll como landmark main, con fondo --bg-home y el contenido arriba en un bloque max-w-md", () => {
    const html = renderLinktree({ store: baseStore, siteId: null, links: [] });

    const mainTag = html.match(/<main[^>]*>/)?.[0] ?? "";
    // #28: pantalla fija sin scroll vertical ni horizontal; el contenido que
    // excede la pantalla queda recortado.
    expect(mainTag).toContain("h-dvh");
    expect(mainTag).toContain("overflow-hidden");
    expect(mainTag).not.toContain("min-h-screen");
    expect(mainTag).toContain("justify-start");
    expect(mainTag).not.toContain("justify-center");
    expect(mainTag).toContain("var(--bg-home)");
    expect(mainTag).toContain("items-center");
    expect(html).toContain("max-w-md");
    expect(html).not.toContain("<header");
    expect(html).not.toContain("<footer");
  });

  it("no renderiza enlaces con URLs corruptas o peligrosas", () => {
    const html = renderLinktree({
      store: { name: "Tienda", logoUrl: null, bio: "Bio" },
      siteId: null,
      links: [
        { id: "bad", label: "Malo", url: "javascript:alert(1)", sortOrder: 0 },
        { id: "ok", label: "Bueno", url: "/catalogo", sortOrder: 1 },
      ],
    });
    expect(html).toContain("Bueno");
    expect(html).not.toContain("Malo");
    expect(html).not.toContain("javascript:");
  });
});

describe("estado vacío de la home sin enlaces (#77)", () => {
  const store = {
    name: "Zapatería Luna",
    logoUrl: "https://bucket.example.com/logo.webp",
    bio: "Zapatos hechos a mano en Bogotá.",
  };

  it("sin enlaces muestra el mensaje de espera de configuración y el CTA a /catalogo en prod", () => {
    const html = renderLinktree({ store, siteId: null, links: [] });

    expect(html).toMatch(/a la espera de configuración/i);
    expect(html).not.toContain("<nav");
    const anchors = html.match(/<a [^>]*>/g) ?? [];
    expect(anchors).toHaveLength(1);
    expect(anchors[0]).toContain('href="/catalogo"');
    expect(html).toContain("Ver catálogo");
  });

  it("conserva ?siteId en el CTA en dev/local", () => {
    const html = renderLinktree({ store, siteId: "demo", links: [] });

    const anchors = html.match(/<a [^>]*>/g) ?? [];
    expect(anchors).toHaveLength(1);
    expect(anchors[0]).toContain('href="/catalogo?siteId=demo"');
  });

  it("trata como vacío el caso en que todos los enlaces son inválidos", () => {
    const html = renderLinktree({
      store,
      siteId: null,
      links: [
        { id: "bad", label: "Malo", url: "javascript:alert(1)", sortOrder: 0 },
        { id: "bad2", label: "Otro", url: "//evil.com", sortOrder: 1 },
      ],
    });

    expect(html).toMatch(/a la espera de configuración/i);
    expect(html).not.toContain("<nav");
    expect(html).not.toContain("Malo");
    expect(html).toContain("Ver catálogo");
  });

  it("con al menos un enlace válido no muestra el estado vacío ni un CTA duplicado", () => {
    const html = renderLinktree({
      store,
      siteId: "demo",
      links: [{ id: "1", label: "Instagram", url: "https://instagram.com/luna", sortOrder: 0 }],
    });

    expect(html).toContain("<nav");
    expect(html).not.toMatch(/a la espera de configuración/i);
    expect(html).not.toContain("Ver catálogo");
    expect(html.match(/<a [^>]*>/g) ?? []).toHaveLength(1);
  });

  it("sin logo conserva el nombre de la tienda y muestra el estado vacío", () => {
    const html = renderLinktree({
      store: { name: "Solo Nombre", logoUrl: null, bio: null },
      siteId: null,
      links: [],
    });

    expect(html).toContain("Solo Nombre");
    expect(html).not.toContain("<img");
    expect(html).toMatch(/a la espera de configuración/i);
    expect(html).toContain("Ver catálogo");
  });

  it("mantiene la pantalla fija con fondo --bg-home y el estado vacío dentro del bloque max-w-md", () => {
    const html = renderLinktree({ store, siteId: null, links: [] });

    const mainTag = html.match(/<main[^>]*>/)?.[0] ?? "";
    expect(mainTag).toContain("h-dvh");
    expect(mainTag).toContain("max-h-dvh");
    expect(mainTag).toContain("overflow-hidden");
    expect(mainTag).toContain("var(--bg-home)");
    expect(html).toContain("max-w-md");
    // El estado vacío va dentro del bloque, no como hermano fijo.
    const content = html.match(/<div class="mx-auto flex w-full max-w-md[\s\S]*<\/main>/)?.[0] ?? "";
    expect(content).toMatch(/a la espera de configuración/i);
    expect(content).toContain('href="/catalogo"');
  });
});

describe("loader de la home", () => {
  it("devuelve los enlaces ordenados por sortOrder para la tienda resuelta", async () => {
    const runtime = { requestId: "req-1", api: {} };
    mocks.resolveStoreQuery.mockReturnValue({ slug: "luna", siteId: "demo", runtime });
    mocks.listPublicStoreLinks.mockResolvedValue({
      items: [
        { id: "b", label: "B", url: "/b", sortOrder: 20 },
        { id: "a", label: "A", url: "/a", sortOrder: 10 },
      ],
    });

    const result = await loader({
      request: new Request("https://luna.localhost/?siteId=demo"),
      params: {},
      context: {},
    } as never);

    expect(mocks.listPublicStoreLinks).toHaveBeenCalledWith(runtime.api, "luna");
    expect(result).toEqual({
      siteId: "demo",
      links: [
        { id: "a", label: "A", url: "/a", sortOrder: 10 },
        { id: "b", label: "B", url: "/b", sortOrder: 20 },
      ],
    });
  });

  it("sin enlaces devuelve la lista vacía sin redirigir (la home pinta su estado vacío)", async () => {
    const runtime = { requestId: "req-1", api: {} };
    mocks.resolveStoreQuery.mockReturnValue({ slug: "luna", siteId: null, runtime });
    mocks.listPublicStoreLinks.mockResolvedValue({ items: [] });

    const result = await loader({
      request: new Request("https://luna.tucatalogo.live/"),
      params: {},
      context: {},
    } as never);

    expect(result).toEqual({ siteId: null, links: [] });
    expect(result instanceof Response).toBe(false);
  });

  it("traduce fallos del API con throwApiFailure (404 idéntico si la tienda no está disponible)", async () => {
    const runtime = { requestId: "req-1", api: {} };
    const error = new Error("not-found");
    mocks.resolveStoreQuery.mockReturnValue({ slug: "luna", siteId: null, runtime });
    mocks.listPublicStoreLinks.mockRejectedValue(error);

    await loader({
      request: new Request("https://luna.tucatalogo.live/"),
      params: {},
      context: {},
    } as never);

    expect(mocks.throwApiFailure).toHaveBeenCalledWith(runtime, error, "home.links_failed");
  });
});

describe("meta de la home", () => {
  function rootData(overrides: Record<string, unknown> = {}) {
    return {
      requestId: "req-1",
      environment: "production",
      noindex: false,
      surface: "storefront",
      siteId: null,
      store: {
        slug: "luna",
        name: "Zapatería Luna",
        logoUrl: "https://bucket.tucatalogo.live/logo.webp",
        currency: "COP",
        hasWhatsapp: true,
        whatsappNumber: "584121234567",
        address: null,
        phone: null,
        bio: "Zapatos hechos a mano.",
      },
      categories: [],
      mode: "light",
      theme: null,
      adminCss: null,
      canonicalBase: "https://luna.tucatalogo.live",
      ...overrides,
    };
  }

  it("expone título, descripción, canonical, OG y robots por tienda", () => {
    const descriptors = meta({
      matches: [{ loaderData: rootData() }, { loaderData: {} }],
    } as never) as Array<Record<string, unknown>>;

    expect(descriptors).toContainEqual({ title: expect.stringContaining("Zapatería Luna") });
    expect(descriptors).toContainEqual({
      name: "description",
      content: "Zapatos hechos a mano.",
    });
    expect(descriptors).toContainEqual({
      tagName: "link",
      rel: "canonical",
      href: "https://luna.tucatalogo.live/",
    });
    expect(descriptors).toContainEqual({
      property: "og:url",
      content: "https://luna.tucatalogo.live/",
    });
    expect(descriptors).toContainEqual({
      property: "og:site_name",
      content: "Zapatería Luna",
    });
    expect(descriptors).toContainEqual({
      property: "og:image",
      content: "https://bucket.tucatalogo.live/logo.webp",
    });
    expect(descriptors).toContainEqual({ name: "robots", content: "index, follow" });
  });

  it("respeta el noindex lógico actual fuera de producción", () => {
    const descriptors = meta({
      matches: [{ loaderData: rootData({ noindex: true }) }, { loaderData: {} }],
    } as never) as Array<Record<string, unknown>>;
    expect(descriptors).toContainEqual({ name: "robots", content: "noindex, nofollow" });
  });

  it("sin bio usa una descripción por tienda sin placeholders de UI", () => {
    const root = rootData();
    const descriptors = meta({
      matches: [
        { loaderData: { ...root, store: { ...root.store, bio: null } } },
        { loaderData: {} },
      ],
    } as never) as Array<Record<string, unknown>>;
    const description = descriptors.find((item) => item.name === "description");
    expect(description?.content).toContain("Zapatería Luna");
    expect(String(description?.content)).not.toMatch(/bio/i);
  });
});
