import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("react-router", () => ({
  Form: ({ children, ...props }: Record<string, unknown>) =>
    createElement("form", props, children as React.ReactNode),
  Link: ({ children, to, ...props }: Record<string, unknown>) =>
    createElement(
      "a",
      { href: typeof to === "string" ? to : "#", ...props },
      children as React.ReactNode,
    ),
  useSubmit: () => vi.fn(),
  useNavigation: () => ({ state: "idle" }),
  useFetcher: () => ({
    data: undefined,
    state: "idle",
    Form: ({ children, ...props }: Record<string, unknown>) =>
      createElement("form", props, children as React.ReactNode),
  }),
}));

import { ProductForm } from "../app/components/panel/product-form";
import formSource from "../app/components/panel/product-form.tsx?raw";

function removeImageButtonSource(): string {
  const match = formSource.match(
    /<button[^>]*onClick=\{\(\) => removeStagedImage\(idx\)\}[\s\S]*?<\/button>/,
  );
  expect(match, "debe existir el botón que quita una imagen staged").not.toBeNull();
  return match![0];
}

describe("ProductForm — botón Quitar imagen", () => {
  it("es un botón con cursor, foco visible con tokens y estado disabled del panel", () => {
    const button = removeImageButtonSource();

    expect(button).toContain('type="button"');
    expect(button).toContain("disabled={submitting}");
    expect(button).toContain("cursor-pointer");
    expect(button).toContain("focus-visible:outline-none");
    expect(button).toContain("focus-visible:ring-2");
    expect(button).toContain("focus-visible:ring-[var(--color-ring)]");
    expect(button).toContain("disabled:cursor-not-allowed");
    expect(button).toContain("disabled:opacity-60");
    expect(button.toLowerCase()).not.toMatch(/#[0-9a-f]{3,8}\b/);
  });

  it("tiene target táctil de al menos 40px sin agrandar el icono visual", () => {
    const button = removeImageButtonSource();

    expect(button).toMatch(/className="[^"]*\bsize-10\b/);
    expect(button).toMatch(/<span[^>]*aria-hidden="true"[\s\S]*✕[\s\S]*<\/span>/);
  });

  it("conserva la etiqueta accesible independiente del icono decorativo", () => {
    const button = removeImageButtonSource();

    expect(button).toContain("aria-label={`Quitar imagen ${idx + 1}`}");
    expect(button).not.toMatch(/aria-label="[^"]*✕/);
  });

  it("sin imágenes staged no renderiza el botón Quitar imagen", () => {
    const html = renderToStaticMarkup(
      createElement(ProductForm as never, {
        mode: "create",
        categories: [],
        currency: "USD",
      } as never),
    );

    expect(html).not.toContain("Quitar imagen");
    expect(html).not.toContain("Vista previa");
  });
});
