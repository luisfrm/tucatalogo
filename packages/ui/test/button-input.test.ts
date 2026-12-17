import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Button } from "../src/button";
import { Input } from "../src/input";
import { InputGroup, inputGroupVariants } from "../src/input-group";
import { PasswordInput, type PasswordInputProps } from "../src/password-input";

function countOf(text: string, needle: string): number {
  return text.split(needle).length - 1;
}

describe("Button components API", () => {
  it("renders type=button by default and forwards native props", () => {
    const html = renderToStaticMarkup(
      createElement(Button, { name: "accion", title: "x" }, "Guardar"),
    );
    expect(html).toContain('type="button"');
    expect(html).toContain('name="accion"');
    expect(html).toContain('title="x"');
    expect(html).toContain("Guardar");
  });

  it("supports asChild without adding button type", () => {
    const html = renderToStaticMarkup(
      createElement(Button, { asChild: true }, createElement("a", { href: "/catalogo" }, "Ir")),
    );
    expect(html).toContain("<a ");
    expect(html).toContain('href="/catalogo"');
    expect(html).not.toContain('type="button"');
  });

  it("con asChild no emite disabled y comunica carga/deshabilitado con aria", () => {
    const loading = renderToStaticMarkup(
      createElement(
        Button,
        {
          asChild: true,
          loading: true,
          leftIcon: createElement("span", { "data-icon": "left" }),
          rightIcon: createElement("span", { "data-icon": "right" }),
        },
        createElement("a", { href: "/catalogo" }, "Ir"),
      ),
    );
    expect(loading).toContain('aria-busy="true"');
    expect(loading).toContain('aria-disabled="true"');
    expect(loading).not.toMatch(/\sdisabled=/);
    expect(loading).not.toContain("animate-spin");
    expect(loading).not.toContain("data-icon");

    const disabled = renderToStaticMarkup(
      createElement(
        Button,
        { asChild: true, disabled: true },
        createElement("a", { href: "/catalogo" }, "Ir"),
      ),
    );
    expect(disabled).toContain('aria-disabled="true"');
    expect(disabled).not.toMatch(/\sdisabled=/);
  });

  it("no expone el radio literal none", () => {
    // @ts-expect-error `none` se eliminó: los radios salen de tokens.
    const invalid = createElement(Button, { rounded: "none" }, "Ir");
    expect(invalid).toBeTruthy();
  });

  it("renders leftIcon and rightIcon", () => {
    const icons = renderToStaticMarkup(
      createElement(
        Button,
        {
          leftIcon: createElement("span", { "data-icon": "left" }),
          rightIcon: createElement("span", { "data-icon": "right" }),
        },
        "Enviar",
      ),
    );
    expect(icons).toContain('data-icon="left"');
    expect(icons).toContain('data-icon="right"');
    expect(icons).not.toContain("animate-spin");
  });

  it("loading oculta el contenido en layout y accesible, deshabilita, marca aria-busy y centra un único spinner", () => {
    const loading = renderToStaticMarkup(
      createElement(
        Button,
        { loading: true, leftIcon: createElement("span", { "data-icon": "left" }) },
        "Enviando",
      ),
    );
    expect(loading).toMatch(/<button[^>]*disabled=""/);
    expect(loading).toContain('aria-busy="true"');
    expect(loading).toContain("motion-reduce:animate-none");
    expect(loading).toContain('aria-hidden="true"');
    expect(loading).toContain('focusable="false"');
    // El contenido sigue en el DOM y en layout (wrapper opacity-0, no sr-only/display:none).
    expect(loading).toContain("Enviando");
    expect(loading).toContain('data-icon="left"');
    expect(loading).toMatch(/<span[^>]*opacity-0[^>]*>/);
    expect(loading).not.toContain("sr-only");
    expect(loading).not.toMatch(/class="[^"]*\bhidden\b[^"]*"/);
    expect(loading).not.toContain("display:none");
    expect(loading).not.toContain("visibility:hidden");
    // Un único spinner centrado, sin clases del contrato viejo.
    expect(countOf(loading, "animate-spin")).toBe(1);
    expect(loading).toContain("relative");
    expect(loading).toContain("absolute");
    expect(loading).toContain("inset-0");
    expect(loading).toContain("m-auto");
    expect(loading).toContain("pointer-events-none");
    expect(loading).not.toContain("right-1");
    expect(loading).not.toContain("right-0.5");
    // Mismas dimensiones: conserva el padding del tamaño.
    expect(loading).toContain("px-4");
    expect(loading).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });

  it("loading con rightIcon también lo oculta y centra el spinner (no lo sustituye en su slot)", () => {
    const loading = renderToStaticMarkup(
      createElement(
        Button,
        {
          loading: true,
          rightIcon: createElement("span", { "data-icon": "right" }),
        },
        "Enviar",
      ),
    );
    expect(loading).toContain("Enviar");
    expect(loading).toContain('data-icon="right"');
    expect(loading).toMatch(/<span[^>]*opacity-0[^>]*>[\s\S]*data-icon="right"[\s\S]*<\/span>/);
    expect(countOf(loading, "animate-spin")).toBe(1);
    expect(loading).toContain("inset-0");
    expect(loading).toContain("m-auto");
    expect(loading).toContain("px-4");
  });

  it("sin loading no añade wrapper oculto, spinner, aria-busy ni relative", () => {
    const html = renderToStaticMarkup(
      createElement(
        Button,
        {
          leftIcon: createElement("span", { "data-icon": "left" }),
          rightIcon: createElement("span", { "data-icon": "right" }),
        },
        "Enviar",
      ),
    );
    expect(html).toContain("Enviar");
    expect(html).toContain('data-icon="left"');
    expect(html).toContain('data-icon="right"');
    expect(html).not.toContain("animate-spin");
    expect(html).not.toContain("opacity-0");
    expect(html).not.toContain('aria-busy="true"');
    expect(html).not.toContain('aria-hidden="true"');
    expect(html).not.toMatch(/\sdisabled=""/);
    expect(html).not.toContain("relative");
    expect(html).toContain("px-4");
  });

  it("loading escala el spinner centrado por size y conserva dimensiones", () => {
    const expected: Array<[NonNullable<Parameters<typeof Button>[0]>["size"], string]> = [
      ["sm", "size-2.5"],
      ["md", "size-3"],
      ["lg", "size-4"],
      ["icon", "size-4"],
    ];
    for (const [size, spinnerSize] of expected) {
      const html = renderToStaticMarkup(
        createElement(
          Button,
          { size, loading: true, "aria-label": size === "icon" ? "Guardar" : undefined },
          size === "icon" ? createElement("span", { "data-icon": "save" }) : "Guardar",
        ),
      );
      expect(html).toContain("disabled");
      expect(html).toContain('aria-busy="true"');
      expect(countOf(html, "animate-spin")).toBe(1);
      const spinnerClass = html.match(/<svg[^>]*class="([^"]*)"/)?.[1] ?? "";
      expect(spinnerClass).toContain("absolute");
      expect(spinnerClass).toContain("inset-0");
      expect(spinnerClass).toContain("m-auto");
      expect(spinnerClass).toContain("animate-spin");
      expect(spinnerClass.split(" ")).toContain(spinnerSize);
      expect(html).toContain("opacity-0");
    }
  });

  it("loading en size=icon oculta el contenido, conserva aria-label y dimensiones y centra el spinner size-4", () => {
    const iconOnly = renderToStaticMarkup(
      createElement(
        Button,
        { size: "icon", loading: true, "aria-label": "Guardar" },
        createElement("span", { "data-icon": "save" }),
      ),
    );
    expect(iconOnly).toContain('aria-label="Guardar"');
    expect(iconOnly).toContain("disabled");
    expect(iconOnly).toContain('aria-busy="true"');
    expect(countOf(iconOnly, "animate-spin")).toBe(1);
    const iconSpinnerClass = iconOnly.match(/<svg[^>]*class="([^"]*)"/)?.[1] ?? "";
    expect(iconSpinnerClass).toContain("absolute");
    expect(iconSpinnerClass).toContain("inset-0");
    expect(iconSpinnerClass).toContain("m-auto");
    expect(iconSpinnerClass.split(" ")).toContain("size-4");
    expect(iconOnly).toMatch(/<span[^>]*opacity-0[^>]*>[\s\S]*data-icon="save"[\s\S]*<\/span>/);
    expect(iconOnly).toContain("size-11");
    expect(iconOnly).toContain("p-0");
  });

  it("asChild con loading no renderiza el spinner y conserva el contenido visible", () => {
    const html = renderToStaticMarkup(
      createElement(
        Button,
        { asChild: true, loading: true },
        createElement("a", { href: "/x" }, "Ir"),
      ),
    );
    expect(html).not.toContain("animate-spin");
    expect(html).not.toContain("<svg");
    expect(html).not.toContain("opacity-0");
    expect(html).toContain("Ir");
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('aria-disabled="true"');
  });

  it("exposes rounded variants resolved by tokens", () => {
    const html = renderToStaticMarkup(
      createElement(Button, { rounded: "full", variant: "secondary", size: "sm" }, "Pill"),
    );
    expect(html).toContain("rounded-full");
    const tokenRounded = renderToStaticMarkup(createElement(Button, null, "Token"));
    expect(tokenRounded).toContain("rounded-[var(--radius-button)]");
  });

  it("uses forwardRef and sets displayName", () => {
    expect(Button.displayName).toBe("Button");
    const { $$typeof } = Button as unknown as { $$typeof: symbol };
    expect(typeof $$typeof).toBe("symbol");
  });
});

describe("Input components API", () => {
  it("renders label, hint and error wired with useId when no id is given", () => {
    const html = renderToStaticMarkup(
      createElement(Input, {
        label: "Correo",
        hint: "Lo usaremos para avisarte",
        error: "Correo inválido",
        name: "email",
      }),
    );
    expect(html).toContain("<label");
    expect(html).toContain("Correo");
    expect(html).toContain("aria-invalid=\"true\"");
    expect(html).toMatch(/aria-describedby="[^"]*-hint[^"]*-error"/);
    expect(html).toContain('role="alert"');
    expect(html).toContain("Correo inválido");
    expect(html).toContain("Lo usaremos para avisarte");
  });

  it("uses variant, size and state classes with wrapperClassName vs className", () => {
    const html = renderToStaticMarkup(
      createElement(Input, {
        id: "buscar",
        variant: "search",
        size: "sm",
        state: "invalid",
        label: "Buscar",
        wrapperClassName: "wrapper-custom",
        className: "input-custom",
        leftIcon: createElement("span", { "data-icon": "search" }),
        rightElement: createElement("button", { type: "button" }, "Limpiar"),
      }),
    );
    expect(html).toContain("wrapper-custom");
    expect(html).toContain("input-custom");
    expect(html).toContain("rounded-[var(--radius-search)]");
    expect(html).toContain("h-11");
    expect(html).toContain("text-base");
    expect(html).toContain('data-icon="search"');
    expect(html).toContain("Limpiar");
    expect(html).toContain('aria-invalid="true"');
  });

  it("maps legacy invalid prop to aria-invalid and keeps bare input compatibility", () => {
    const html = renderToStaticMarkup(
      createElement(Input, { id: "solo", name: "q", invalid: true, className: "custom" }),
    );
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain("custom");
    expect(html).toContain("rounded-[var(--radius-input)]");
    expect(html).toContain("h-11");
    expect(html).toContain("sm:h-10");
  });

  it("supports a subtle border variant using the border token", () => {
    const html = renderToStaticMarkup(
      createElement(Input, { id: "precio", variant: "subtle", label: "Precio" }),
    );
    expect(html).toContain("border-[var(--color-border)]");
    expect(html).not.toContain("border-[var(--color-border-strong)]");
  });

  it("uses forwardRef and sets displayName", () => {
    expect(Input.displayName).toBe("Input");
    const { $$typeof } = Input as unknown as { $$typeof: symbol };
    expect(typeof $$typeof).toBe("symbol");
  });
});

describe("PasswordInput", () => {
  it("no acepta las props de campo que desalinean el ojo o chocan con rightElement", () => {
    const base: PasswordInputProps = { id: "pw", invalid: true, name: "password" };
    const html = renderToStaticMarkup(createElement(PasswordInput, base));
    expect(html).toContain('type="password"');
    expect(html).toContain('aria-label="Mostrar contraseña"');
    expect(html).toContain("pr-11");
    expect(html).toContain("focus-visible:border-[var(--color-primary)]");
    expect(html).toContain("aria-[invalid=true]:focus-visible:border-[var(--color-danger)]");
    expect(html).not.toContain("focus-visible:ring-2");
    expect(html).not.toContain("--color-ring");

    // @ts-expect-error label no aplica: el toggle del ojo vive fuera del wrapper de campo.
    const withLabel: PasswordInputProps = { id: "pw", label: "Contraseña" };
    // @ts-expect-error error no aplica en PasswordInput.
    const withError: PasswordInputProps = { id: "pw", error: "Inválida" };
    // @ts-expect-error rightElement choca con el botón del ojo.
    const withRight: PasswordInputProps = { id: "pw", rightElement: createElement("span") };
    // @ts-expect-error wrapperClassName no aplica en PasswordInput.
    const withWrapper: PasswordInputProps = { id: "pw", wrapperClassName: "x" };
    expect(withLabel).toBeTruthy();
    expect(withError).toBeTruthy();
    expect(withRight).toBeTruthy();
    expect(withWrapper).toBeTruthy();
  });
});

describe("InputGroup", () => {
  it("shares an accessible focus-within wrapper with input radius on both sides", () => {
    const html = renderToStaticMarkup(
      createElement(
        InputGroup,
        { "aria-label": "Precio máximo" },
        createElement(Input, { name: "maxPriceMajor" }),
        createElement(Button, { variant: "secondary" }, "Aplicar"),
      ),
    );
    expect(html).toContain('role="group"');
    expect(html).toContain("focus-within:outline-2");
    expect(html).toContain("focus-within:outline-[var(--color-primary)]");
    expect(html).toContain("has-[[aria-invalid=true]]:focus-within:outline-[var(--color-danger)]");
    expect(html).not.toContain("focus-within:ring-2");
    expect(inputGroupVariants()).not.toContain("--color-ring");
    expect(inputGroupVariants()).not.toContain("[&_input]:focus-visible:ring-0");
    expect(inputGroupVariants()).toContain("rounded-[var(--radius-input)]");
    expect(inputGroupVariants()).toContain("[&_input]:rounded-l-[var(--radius-input)]");
    expect(inputGroupVariants()).toContain("[&_button]:rounded-r-[var(--radius-input)]");
    expect(inputGroupVariants()).toContain("[&_input]:h-11");
    expect(html).toContain("<input");
    expect(html).toContain("Aplicar");
  });
});
