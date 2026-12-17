import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Button } from "../src/button";
import { Input } from "../src/input";
import { InputGroup, inputGroupVariants } from "../src/input-group";
import { PasswordInput, type PasswordInputProps } from "../src/password-input";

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

  it("loading conserva el texto y el leftIcon, deshabilita, marca aria-busy y pone el spinner a la derecha", () => {
    const loading = renderToStaticMarkup(
      createElement(
        Button,
        { loading: true, leftIcon: createElement("span", { "data-icon": "left" }) },
        "Enviando",
      ),
    );
    expect(loading).toContain("disabled");
    expect(loading).toContain('aria-busy="true"');
    expect(loading).toContain("motion-reduce:animate-none");
    expect(loading).toContain('aria-hidden="true"');
    expect(loading).toContain("Enviando");
    expect(loading).toContain('data-icon="left"');
    // El spinner va después del texto y fuera del flujo: no desplaza el label ni
    // cambia el padding/ancho del botón (sigue con px-4, sin gap extra).
    expect(loading.indexOf("Enviando")).toBeLessThan(loading.indexOf("animate-spin"));
    expect(loading).toContain("relative");
    expect(loading).toContain("absolute");
    expect(loading).toContain("right-1");
    expect(loading).toContain("px-4");
    expect(loading).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });

  it("loading sustituye a rightIcon en su slot sin duplicar iconos", () => {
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
    expect(loading).toContain("animate-spin");
    expect(loading).not.toContain('data-icon="right"');
  });

  it("loading en size=icon conserva dimensiones y centra el spinner sobre el contenido", () => {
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
    expect(iconOnly).toContain("animate-spin");
    expect(iconOnly).toContain("inset-0");
    expect(iconOnly).toContain('data-icon="save"');
    expect(iconOnly).toContain("size-11");
    expect(iconOnly).toContain("p-0");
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
