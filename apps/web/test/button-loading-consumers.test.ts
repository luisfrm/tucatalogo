import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  navigationState: "idle" as "idle" | "submitting",
  fetcherState: "idle" as "idle" | "submitting",
  fetcherData: undefined as Record<string, unknown> | undefined,
}));

vi.mock("react-router", async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>;
  return {
    ...actual,
    Form: ({ children, ...props }: Record<string, unknown>) =>
      createElement("form", props, children as React.ReactNode),
    Link: ({ children, to, ...props }: Record<string, unknown>) =>
      createElement(
        "a",
        { href: typeof to === "string" ? to : "#", ...props },
        children as React.ReactNode,
      ),
    useSubmit: () => vi.fn(),
    useNavigation: () => ({ state: mocks.navigationState }),
    useNavigate: () => vi.fn(),
    useFetcher: () => ({
      data: mocks.fetcherData,
      state: mocks.fetcherState,
      Form: ({ children, ...props }: Record<string, unknown>) =>
        createElement("form", props, children as React.ReactNode),
    }),
  };
});

import productFormSource from "../app/components/panel/product-form.tsx?raw";
import imageUploadersSource from "../app/components/panel/image-uploaders.tsx?raw";
import panelUiSource from "../app/components/panel/panel-ui.tsx?raw";
import settingsFormSource from "../app/components/panel/settings-form.tsx?raw";
import loginSource from "../app/routes/panel-admin/login.tsx?raw";
import recuperarSource from "../app/routes/panel-admin/recuperar.tsx?raw";
import resetPasswordSource from "../app/routes/panel-admin/reset-password.tsx?raw";
import categoriesSource from "../app/routes/panel-admin/categories.tsx?raw";
import linksSource from "../app/routes/panel-admin/links.tsx?raw";
import heroSource from "../app/routes/panel-admin/hero.tsx?raw";
import settingsSource from "../app/routes/panel-admin/settings.tsx?raw";
import productEditSource from "../app/routes/panel-admin/product-edit.tsx?raw";
import productsSource from "../app/routes/panel-admin/products.tsx?raw";
import { ProductForm } from "../app/components/panel/product-form";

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

function buttonBlocks(source: string): string[] {
  return source.match(/<Button[\s\S]*?<\/Button>/g) ?? [];
}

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

beforeEach(() => {
  mocks.navigationState = "idle";
  mocks.fetcherState = "idle";
  mocks.fetcherData = undefined;
});

describe("consumidores de Button usan loading con label fijo", () => {
  it("ProductForm mantiene el label y mueve el progreso a un role=status separado", () => {
    expect(productFormSource).toContain("loading={submitting}");
    const buttons = buttonBlocks(productFormSource);
    expect(buttons.some((block) => block.includes("Guardar cambios"))).toBe(true);
    expect(buttons.some((block) => block.includes("Crear producto"))).toBe(true);
    expect(buttons.some((block) => block.includes("uploadStatus"))).toBe(false);
    expect(buttons.some((block) => block.includes("Guardando..."))).toBe(false);
    expect(productFormSource).toContain('role="status"');
    expect(productFormSource).toContain("uploadStatus");
  });

  it("image-uploaders pasa busy a loading y conserva labels fijos con status separado", () => {
    // El uploader de producto ya no tiene botón «Subir imagen»: el dropzone sube
    // directamente y marca su estado ocupado con `busy` + role="status".
    expect(count(imageUploadersSource, "loading={busy")).toBeGreaterThanOrEqual(3);
    expect(imageUploadersSource).toContain("busy={busy}");
    for (const label of [
      "Actualizar logo",
      "Añadir slide",
      "Reemplazar imágenes",
    ]) {
      expect(imageUploadersSource).toContain(label);
    }
    for (const block of buttonBlocks(imageUploadersSource)) {
      expect(block).not.toMatch(/Optimizando|Subiendo|Guardando/);
    }
    expect(imageUploadersSource).toContain('role="status"');
    expect(imageUploadersSource).toContain("Optimizando…");
    expect(imageUploadersSource).toContain("Subiendo…");
    expect(imageUploadersSource).toContain("Guardando…");
  });

  it("login, recuperar y reset-password usan loading={pending} con label fijo y texto de estado", () => {
    expect(loginSource).toMatch(/<Button[^>]*loading=\{pending\}[^>]*>[\s\S]*?Iniciar sesión/);
    expect(loginSource).not.toContain('pending ? "Entrando…" : "Iniciar sesión"');
    expect(loginSource).toContain("Entrando…");
    expect(loginSource).toContain('role="status"');

    expect(recuperarSource).toMatch(
      /<Button[^>]*loading=\{pending\}[^>]*>[\s\S]*?Enviar enlace/,
    );
    expect(recuperarSource).not.toContain('pending ? "Enviando…" : "Enviar enlace"');
    expect(recuperarSource).toContain("Enviando…");
    expect(recuperarSource).toContain('role="status"');

    expect(resetPasswordSource).toMatch(
      /<Button[^>]*loading=\{pending\}[^>]*>[\s\S]*?Cambiar contraseña/,
    );
    expect(resetPasswordSource).not.toContain('pending ? "Guardando…" : "Cambiar contraseña"');
    expect(resetPasswordSource).toContain("Guardando…");
    expect(resetPasswordSource).toContain('role="status"');
  });

  it("categories, links, hero, settings, product-edit y products añaden loading a sus acciones", () => {
    expect(categoriesSource).toMatch(/<Button[^>]*loading=\{pending/);
    expect(categoriesSource).toContain("Crear categoría");
    expect(linksSource).toMatch(/<Button[^>]*loading=\{pending/);
    expect(linksSource).toContain("Añadir enlace");
    expect(heroSource).toMatch(/<Button[^>]*loading=\{pending/);
    expect(heroSource).toContain("Guardar slide");
    expect(settingsFormSource).toMatch(/<Button[^>]*loading=\{pending\}/);
    expect(settingsSource).toMatch(/<Button[^>]*loading=\{pending\}/);
    expect(settingsSource).toContain("Reactivar tienda");
    expect(settingsSource).toContain("Suspender tienda");
    expect(settingsSource).toContain("Eliminar tienda definitivamente");
    expect(productEditSource).toMatch(/<Button[^>]*loading=\{pending/);
    expect(productEditSource).toContain("Eliminar producto");
    expect(productEditSource).toContain("Eliminar imagen");
    expect(productsSource).toMatch(/<Button[^>]*loading=\{pending/);
    expect(productsSource).toContain("Ocultar");
    expect(productsSource).toContain("Mostrar");
  });

  it("ConfirmDeleteDialog aplica loading al botón de confirmar (no al trigger)", () => {
    expect(panelUiSource).toContain("loading?: boolean");
    expect(panelUiSource).toMatch(/<Button[^>]*variant="danger"[^>]*loading=\{loading\}/);
    expect(panelUiSource).toMatch(/<Button[^>]*variant="ghost"[^>]*disabled=\{disabled\}/);
    expect(categoriesSource).toContain("loading={pending}");
    expect(linksSource).toContain("loading={pending}");
    expect(heroSource).toContain("loading={pending}");
    expect(settingsSource).toContain("loading={pending}");
    expect(productsSource).toContain("loading={pending}");
  });
});

describe("ProductForm loading y caso negativo ok:false", () => {
  it("en submitting conserva el label original con spinner, disabled y aria-busy", () => {
    mocks.fetcherState = "submitting";
    const html = renderProductEdit();
    expect(html).toMatch(
      /<button(?=[^>]*disabled="")(?=[^>]*aria-busy="true")[^>]*><span[^>]*opacity-0[^>]*>Guardar cambios<\/span><svg[^>]*aria-hidden="true"/,
    );
    expect(html).toContain("animate-spin");
    expect(html).toContain("motion-reduce:animate-none");
    expect(html).toContain('role="status"');
    expect(html).toContain("Guardando…");
  });

  it("tras un fallo ok:false el botón vuelve habilitado con su label original sin spinner", () => {
    mocks.fetcherData = {
      ok: false,
      intent: "product-edit",
      code: "VALIDATION_ERROR",
      status: 400,
      fieldErrors: {},
    };
    const html = renderProductEdit();
    expect(html).toContain(">Guardar cambios<");
    expect(html).not.toMatch(/<button[^>]*aria-busy="true"/);
    expect(html).not.toMatch(/<button[^>]*disabled=""/);
    expect(html).not.toContain("animate-spin");
    expect(html).not.toContain('role="status"');
  });
});
