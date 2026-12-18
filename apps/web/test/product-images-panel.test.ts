import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  fetcherData: undefined as Record<string, unknown> | undefined,
  fetcherState: "idle" as "idle" | "submitting",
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
    useActionData: () => undefined,
    useNavigation: () => ({ state: "idle" }),
    useFetcher: () => ({
      data: mocks.fetcherData,
      state: mocks.fetcherState,
      submit: vi.fn(),
      Form: ({ children, ...props }: Record<string, unknown>) =>
        createElement("form", props, children as React.ReactNode),
    }),
  };
});

vi.mock("~/lib/runtime.server", () => ({
  createRequestRuntime: vi.fn(),
  resolveStoreRequest: vi.fn(),
  throwApiFailure: vi.fn(),
  fail: vi.fn(),
}));

import { ProductImageUploader } from "../app/components/panel/image-uploaders";
import { ProductForm } from "../app/components/panel/product-form";
import PanelProductEdit from "../app/routes/panel-admin/product-edit";
import panelUiSource from "../app/components/panel/panel-ui.tsx?raw";
import dropzoneSource from "../app/components/panel/image-dropzone.tsx?raw";
import uploadersSource from "../app/components/panel/image-uploaders.tsx?raw";
import formSource from "../app/components/panel/product-form.tsx?raw";
import editSource from "../app/routes/panel-admin/product-edit.tsx?raw";

function image(index: number) {
  return {
    id: `img-${index}`,
    fullUrl: `https://media.test/full-${index}.webp`,
    thumbUrl: `https://media.test/thumb-${index}.webp`,
    alt: `Sandalias ${index}`,
    width: 1600,
    height: 1600,
    sortOrder: index - 1,
  };
}

function renderEdit(imageCount: number, role: "owner" | "reader" = "owner"): string {
  const images = Array.from({ length: imageCount }, (_, idx) => image(idx + 1));
  return renderToStaticMarkup(
    createElement(PanelProductEdit as never, {
      loaderData: {
        role,
        siteId: "luna",
        currency: "USD",
        flash: null,
        categories: [],
        product: {
          id: "prod-1",
          name: "Sandalias",
          slug: "sandalias",
          description: null,
          priceMinor: 4990,
          currency: "USD",
          categoryId: null,
          isActive: true,
          images,
        },
      },
    } as never),
  );
}

function imagesSection(html: string): string {
  const start = html.indexOf(">Imágenes<");
  expect(start, "debe existir la sección Imágenes").toBeGreaterThan(-1);
  // La tarjeta «Eliminar producto» (checkbox propio, fuera de #104) queda fuera.
  const end = html.indexOf(">Eliminar producto<", start);
  return html.slice(start, end === -1 ? undefined : end);
}

beforeEach(() => {
  mocks.fetcherData = undefined;
  mocks.fetcherState = "idle";
});

describe("ficha de producto — miniaturas sin formularios por fila", () => {
  it("no hay input de alt, botón Guardar por imagen, <details> ni checkbox", () => {
    const html = imagesSection(renderEdit(3));
    expect(html).not.toContain("Texto alternativo");
    expect(html).not.toContain('name="alt"');
    expect(html).not.toContain("product-image-alt");
    expect(html).not.toContain(">Guardar<");
    expect(html).not.toContain("<details");
    expect(html).not.toContain('role="checkbox"');
    expect(html).not.toContain('type="checkbox"');
    expect(html).not.toContain("update-image");
    expect(editSource).not.toContain("update-image");
    expect(editSource).not.toContain("updatePanelProductImage");
  });

  it("mantiene la rejilla, enlaza a fullUrl y marca «Portada» solo en la primera", () => {
    const html = imagesSection(renderEdit(3));
    expect(html).toContain("grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4");
    expect(html).toContain('href="https://media.test/full-1.webp"');
    expect(html.split(">Portada<").length - 1).toBe(1);
    expect(html).not.toMatch(/orden \d/);
  });

  it("X roja arriba-derecha con aria-label «Eliminar imagen N», target ≥40px y sin texto «Eliminar» visible", () => {
    const html = imagesSection(renderEdit(3));
    for (const n of [1, 2, 3]) {
      expect(html).toMatch(new RegExp(`<button[^>]*aria-label="Eliminar imagen ${n}"`));
    }
    const xButton = html.match(/<button[^>]*aria-label="Eliminar imagen 1"[^>]*>[\s\S]*?<\/button>/)![0];
    expect(xButton).toMatch(/\bsize-10\b|\bsize-11\b/);
    expect(xButton).toContain("absolute");
    expect(xButton).toContain("right-");
    expect(xButton).toContain("top-");
    expect(xButton).toContain("text-danger");
    expect(xButton).toContain("focus-visible:ring-[var(--color-ring)]");
    expect(xButton).toMatch(/<svg[^>]*aria-hidden="true"/);
    expect(xButton).not.toMatch(/aria-label="[^"]*✕/);
    expect(html).not.toMatch(/>\s*Eliminar\s*</);
  });

  it("la X de eliminar imagen lleva el ribete sutil border-border del tema (#121)", () => {
    const html = imagesSection(renderEdit(3));
    const xButton = html.match(/<button[^>]*aria-label="Eliminar imagen 1"[^>]*>[\s\S]*?<\/button>/)![0];
    const circle = xButton.match(/<span[^>]*class="[^"]*bg-bg\/90[^"]*"[^>]*>/)?.[0] ?? "";

    expect(xButton).toContain("text-danger");
    expect(xButton).toMatch(/\bsize-10\b/);
    expect(xButton).toContain("rounded-full");
    expect(xButton).toContain("border-[length:var(--border-width)]");
    expect(xButton).toContain("border-border");
    expect(xButton).not.toContain("border-transparent");
    expect(circle).toContain("rounded-full");
    expect(circle).toContain("bg-bg/90");
    expect(circle).toContain("border-[length:var(--border-width)]");
    expect(circle).toContain("border-border");
    expect(xButton).toMatch(/<svg[^>]*aria-hidden="true"/);
    expect(editSource).not.toMatch(/\b(?:bg|text|border)-(?:gray|slate|zinc|neutral|stone|red|green)-/);
    expect(editSource).not.toMatch(/\[#[0-9a-f]{3,8}\]/);
  });

  it("cancelar la confirmación no borra: Cancelar es type=button y solo confirmar hace submit", () => {
    expect(panelUiSource).toMatch(
      /<AlertDialogCancel asChild>\s*<Button type="button" variant="secondary" size="md">\s*Cancelar\s*<\/Button>\s*<\/AlertDialogCancel>/,
    );
    expect(panelUiSource).toContain('<input type="hidden" name="confirm" value="eliminar" />');
    expect(editSource).toContain('intent="delete-image"');
    expect(editSource).toContain('fields={{ imageId: image.id }}');
  });

  it("la X abre la confirmación con delete-image + imageId (ConfirmDeleteDialog)", () => {
    expect(editSource).toContain("ConfirmDeleteDialog");
    expect(editSource).toContain('intent="delete-image"');
    expect(editSource).toMatch(/fields=\{\{\s*imageId: image\.id\s*\}\}/);
    expect(editSource).toContain("Eliminar imagen");
  });

  it("flechas accesibles: primera no sube, última no baja; reorder-images intacto", () => {
    const html = imagesSection(renderEdit(3));
    const up1 = html.match(/<button[^>]*aria-label="Subir imagen 1"[^>]*>/)![0];
    const down3 = html.match(/<button[^>]*aria-label="Bajar imagen 3"[^>]*>/)![0];
    const up2 = html.match(/<button[^>]*aria-label="Subir imagen 2"[^>]*>/)![0];
    expect(up1).toContain('disabled=""');
    expect(down3).toContain('disabled=""');
    expect(up2).not.toContain('disabled=""');
    expect(editSource).toContain('value="reorder-images"');
  });

  it("el bloque «Añadir imagen» se sustituye por el dropzone único", () => {
    const html = imagesSection(renderEdit(2));
    expect(html).not.toContain("Añadir imagen");
    expect(html).not.toContain(">Subir imagen<");
    expect(html).toContain('id="product-image-file"');
    expect(html).toContain("border-dashed");
  });

  it("al llegar a 8 el dropzone queda deshabilitado con el aviso «8 de 8 imágenes»", () => {
    const html = imagesSection(renderEdit(8));
    const input = html.match(/<input[^>]*id="product-image-file"[^>]*>/)![0];
    expect(input).toContain('disabled=""');
    expect(html).toContain("8 de 8 imágenes");
  });

  it("en solo lectura no hay X, flechas ni dropzone", () => {
    const html = imagesSection(renderEdit(2, "reader"));
    expect(html).not.toContain("Eliminar imagen");
    expect(html).not.toContain("Subir imagen 1");
    expect(html).not.toContain("product-image-file");
    expect(html).toContain(">Portada<");
  });
});

describe("ProductImageUploader — dropzone de subida directa", () => {
  function renderUploader(currentCount: number): string {
    return renderToStaticMarkup(
      createElement(ProductImageUploader, {
        productName: "Sandalias",
        currentCount,
        maxImages: 8,
      }),
    );
  }

  it("input file accesible sr-only con label enfocable, multiple y accept", () => {
    const html = renderUploader(2);
    const input = html.match(/<input[^>]*id="product-image-file"[^>]*>/)![0];
    expect(input).toContain('type="file"');
    expect(input).toContain("multiple");
    expect(input).toContain('accept="image/jpeg,image/png,image/webp"');
    expect(input).toContain("sr-only");
    expect(input).not.toContain("disabled");
    expect(html).toMatch(/<label[^>]*for="product-image-file"/);
    expect(html).toContain("border-dashed");
    expect(html).toMatch(/<svg[^>]*aria-hidden="true"/);
    expect(html).toContain("JPG, PNG o WebP");
    expect(html).toContain("2 MB");
    expect(html).toContain("2 de 8 imágenes");
    expect(html).not.toContain("Texto alternativo");
    expect(html).not.toContain("product-image-alt");
  });

  it("con fetcher en curso marca el dropzone ocupado y anuncia el progreso", () => {
    mocks.fetcherState = "submitting";
    const html = renderUploader(2);
    const input = html.match(/<input[^>]*id="product-image-file"[^>]*>/)![0];
    expect(input).toContain('disabled=""');
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('role="status"');
    expect(html).toContain("Subiendo…");
  });

  it("drag & drop con preventDefault, resaltado y foco visible con tokens", () => {
    for (const handler of ["onDragEnter", "onDragOver", "onDragLeave", "onDrop"]) {
      expect(dropzoneSource).toContain(handler);
    }
    expect(dropzoneSource).toContain("preventDefault()");
    expect(dropzoneSource).toContain("dataTransfer");
    expect(dropzoneSource).toContain("data-dragging");
    expect(dropzoneSource).toContain("--color-ring");
    expect(dropzoneSource).toContain("@tabler/icons-react");
    // Hex en valores arbitrarios de Tailwind o en literales (no referencias a issues).
    expect(dropzoneSource.toLowerCase()).not.toMatch(/\[#[0-9a-f]{3,8}\]|["'`]#[0-9a-f]{3,8}\b/);
  });

  it("sube en cola secuencial con alt calculado por posición, sin fetch manual", () => {
    expect(uploadersSource).toContain("planProductImageQueue");
    expect(uploadersSource).toContain(
      "productImageAlt(productName, nextUploadPosition(batch.start, batch.uploaded))",
    );
    expect(uploadersSource).not.toMatch(/productImageAlt\([^)]*batch\.index/);
    expect(uploadersSource).toContain('isCreateSuccess(fetcher.data, "upload-image")');
    expect(uploadersSource).toContain('encType: "multipart/form-data"');
    expect(uploadersSource).toContain("Optimizando…");
    expect(uploadersSource).toContain("Subiendo…");
    expect(uploadersSource).not.toContain("initialAltRef");
    expect(uploadersSource).not.toMatch(/\bfetch\s*\(/);
  });
});

describe("ProductForm (alta) — mismo dropzone y alt indexado", () => {
  it("usa el dropzone con «Elegir imágenes (0/8)», multiple y borde discontinuo", () => {
    const html = renderToStaticMarkup(
      createElement(ProductForm as never, {
        mode: "create",
        categories: [],
        currency: "USD",
      } as never),
    );
    expect(html).toContain("Elegir imágenes (0/8)");
    expect(html).toContain("border-dashed");
    const input = html.match(/<input[^>]*type="file"[^>]*>/)![0];
    expect(input).toContain("multiple");
    expect(input).toContain("sr-only");
    expect(formSource).toContain("ImageDropzone");
  });

  it("calcula el alt por imagen con su índice en lugar del alt plano", () => {
    expect(formSource).toContain("productImageAlt(name, i + 1)");
    expect(formSource).not.toContain('name.trim() || "Imagen del producto"');
  });
});
