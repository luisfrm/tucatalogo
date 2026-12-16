import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Button } from "../src/button";
import { Input } from "../src/input";
import { InputGroup, inputGroupVariants } from "../src/input-group";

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

  it("renders leftIcon, rightIcon and a loading spinner that disables and marks aria-busy", () => {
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

    const loading = renderToStaticMarkup(
      createElement(Button, { loading: true }, "Enviando"),
    );
    expect(loading).toContain("disabled");
    expect(loading).toContain('aria-busy="true"');
    expect(loading).toContain("animate-spin");
    expect(loading).toContain("Enviando");
  });

  it("exposes rounded variants resolved by tokens", () => {
    const html = renderToStaticMarkup(
      createElement(Button, { rounded: "full", variant: "secondary", size: "sm" }, "Pill"),
    );
    expect(html).toContain("rounded-full");
    const tokenRounded = renderToStaticMarkup(createElement(Button, null, "Token"));
    expect(tokenRounded).toContain("var(--radius-button");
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
    expect(html).toContain("var(--radius-search");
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
    expect(html).toContain("var(--radius-input");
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
    expect(html).toContain("focus-within:ring-2");
    expect(inputGroupVariants()).toContain("rounded-[var(--radius-input");
    expect(inputGroupVariants()).toContain("[&_input]:rounded-l-[var(--radius-input");
    expect(inputGroupVariants()).toContain("[&_button]:rounded-r-[var(--radius-input");
    expect(inputGroupVariants()).toContain("[&_input]:h-11");
    expect(html).toContain("<input");
    expect(html).toContain("Aplicar");
  });
});
