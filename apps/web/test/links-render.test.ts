import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  actionData: null as
    | {
        ok?: boolean;
        intent?: string;
        linkId?: string;
        code?: string;
        reason?: string;
        status?: number;
        fieldErrors?: Record<string, string>;
      }
    | null,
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
  data: (payload: unknown, init?: { status?: number }) => ({ data: payload, init }),
  useFetcher: () => ({
    data: mocks.actionData,
    state: "idle",
    Form: ({ children, ...props }: Record<string, unknown>) =>
      createElement("form", props, children as React.ReactNode),
  }),
}));

vi.mock("@tucatalogo/api-client", () => ({
  listPanelStoreLinks: vi.fn(),
  createPanelStoreLink: vi.fn(),
  updatePanelStoreLink: vi.fn(),
  deletePanelStoreLink: vi.fn(),
  reorderPanelStoreLinks: vi.fn(),
}));

vi.mock("~/lib/panel.server", () => ({
  requirePanelContext: vi.fn(),
  panelActionFailure: vi.fn(),
}));

vi.mock("~/lib/runtime.server", () => ({
  throwApiFailure: vi.fn(),
}));

import PanelLinks from "../app/routes/panel-admin/links";

const links = [
  { id: "link-1", label: "Catálogo", url: "/catalogo", sortOrder: 0 },
  { id: "link-2", label: "Instagram", url: "https://example.com/instagram", sortOrder: 1 },
];

function render(loaderData: {
  siteId: string | null;
  items: { id: string; label: string; url: string; sortOrder: number }[];
  limit: number;
  flash: string | null;
}) {
  return renderToStaticMarkup(
    createElement(PanelLinks as never, { loaderData } as never),
  );
}

beforeEach(() => {
  mocks.actionData = null;
});

describe("PanelLinks — errores de campo por formulario", () => {
  it("un update inválido muestra el error solo en el formulario de edición que falló", () => {
    mocks.actionData = {
      ok: false,
      intent: "update",
      linkId: "link-2",
      code: "VALIDATION_ERROR",
      status: 400,
      fieldErrors: {
        url: "El enlace debe empezar por http://, https:// o por /",
      },
    };

    const html = render({ siteId: null, items: links, limit: 10, flash: null });

    // El form de alta no recibe el error del update.
    expect(html).not.toContain('id="link-url-error"');
    expect(html).not.toContain('aria-describedby="link-url-error"');

    // El form de edición del enlace que falló sí lo muestra y lo enlaza.
    expect(html).toContain('id="link-url-link-2-error"');
    expect(html).toContain("El enlace debe empezar por http://, https:// o por /");
    expect(html).toMatch(/id="link-url-link-2"[^>]*aria-describedby="link-url-link-2-error"/);
    expect(html).toMatch(/<input[^>]*aria-invalid="true"[^>]*id="link-url-link-2"/);

    // El otro enlace (link-1) no muestra el error de link-2.
    expect(html).not.toContain('id="link-url-link-1-error"');
  });

  it("un create inválido sí muestra el error en el formulario de alta", () => {
    mocks.actionData = {
      ok: false,
      intent: "create",
      code: "VALIDATION_ERROR",
      status: 400,
      fieldErrors: { url: "El enlace debe empezar por http://, https:// o por /" },
    };

    const html = render({ siteId: null, items: links, limit: 10, flash: null });

    expect(html).toContain('id="link-url-error"');
    expect(html).toContain('aria-describedby="link-url-error"');
    expect(html).not.toContain('id="link-url-link-2-error"');
  });
});

describe("PanelLinks — tope de 10 enlaces", () => {
  const tenItems = Array.from({ length: 10 }, (_, index) => ({
    id: `link-${index + 1}`,
    label: `Enlace ${index + 1}`,
    url: `/enlace-${index + 1}`,
    sortOrder: index,
  }));

  it("con 10 enlaces muestra el aviso y deshabilita el alta", () => {
    const html = render({ siteId: null, items: tenItems, limit: 10, flash: null });

    expect(html).toContain("Has alcanzado el máximo de 10 enlaces.");
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Añadir enlace<\/button>/);
  });

  it("con 9 enlaces no muestra el aviso y permite añadir", () => {
    const html = render({ siteId: null, items: tenItems.slice(0, 9), limit: 10, flash: null });

    expect(html).not.toContain("Has alcanzado el máximo");
    expect(html).not.toMatch(/<button[^>]*disabled=""[^>]*>Añadir enlace<\/button>/);
  });
});
