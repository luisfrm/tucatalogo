import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Checkbox } from "../src/checkbox";
import { PasswordInput } from "../src/password-input";
import { Select, type SelectOption } from "../src/select";

const OPTIONS: SelectOption[] = [
  { value: "EUR", label: "Euro" },
  { value: "COP", label: "Peso colombiano" },
];

function renderSelect(props: Record<string, unknown> = {}): string {
  return renderToStaticMarkup(
    createElement(Select, {
      items: OPTIONS,
      placeholder: "Elige",
      ...props,
    }),
  );
}

describe("Select (single parameterized component)", () => {
  it("marks aria-invalid on the trigger only when invalid is true", () => {
    expect(renderSelect()).not.toContain("aria-invalid");
    expect(renderSelect({ invalid: false })).not.toContain("aria-invalid");
    expect(renderSelect({ invalid: true })).toContain('aria-invalid="true"');
  });

  it("renders a combobox trigger, decorative chevron, and hidden input when name is provided", () => {
    const html = renderSelect({
      id: "signup-currency",
      name: "currency",
      defaultValue: "EUR",
      required: true,
      "aria-describedby": "signup-currency-hint",
    });
    expect(html).toContain('role="combobox"');
    expect(html).toContain('id="signup-currency"');
    expect(html).toContain('aria-describedby="signup-currency-hint"');
    expect(html).toContain('type="hidden"');
    expect(html).toContain('name="currency"');
    expect(html).toContain('value="EUR"');
    expect(html).toContain("cursor-pointer");
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('focusable="false"');
    expect(html).toContain('aria-required="true"');
    expect(html).toMatch(/<select[^>]*required=""/);
  });

  it("does not mark the trigger or native select as required when required is not set", () => {
    const html = renderSelect({ name: "currency" });
    expect(html).not.toContain("aria-required");
    expect(html).not.toMatch(/<select[^>]*required/);
  });

  it("supports empty-string options without leaking internal sentinel values", () => {
    const html = renderSelect({
      name: "category",
      defaultValue: "",
      items: [{ value: "", label: "Todas" }, ...OPTIONS],
    });
    expect(html).toContain('name="category"');
    expect(html).toContain('value=""');
    expect(html).not.toContain("__empty__");
  });

  it("supports disabled state on the trigger", () => {
    const disabled = renderSelect({ name: "currency", disabled: true });
    expect(disabled).toContain("disabled");
    expect(disabled).toContain("disabled:opacity-60");
  });

  it("keeps the open trigger hit-testable so it can toggle the dropdown closed", () => {
    const html = renderSelect();
    expect(html).toContain("data-[state=open]:pointer-events-auto");
  });
});

describe("PasswordInput (markup)", () => {
  it("renders a password input with an accessible eye icon toggle button", () => {
    const html = renderToStaticMarkup(
      createElement(PasswordInput, { id: "pwd", name: "password" }),
    );
    expect(html).toContain('type="password"');
    expect(html).toContain('aria-label="Mostrar contraseña"');
    expect(html).toContain('aria-pressed="false"');
    expect(html).toContain("<svg");
    expect(html).toContain("cursor-pointer");
  });

  it("reflects controlled visible state and invalid state", () => {
    const html = renderToStaticMarkup(
      createElement(PasswordInput, {
        id: "pwd",
        name: "password",
        visible: true,
        invalid: true,
      }),
    );
    expect(html).toContain('type="text"');
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain('aria-label="Ocultar contraseña"');
    expect(html).toContain('aria-pressed="true"');
  });
});

describe("Checkbox (markup)", () => {
  it("renders a Radix checkbox button with cursor-pointer and invalid support", () => {
    const normal = renderToStaticMarkup(
      createElement(Checkbox, { id: "terms", name: "terms" }),
    );
    expect(normal).toContain('role="checkbox"');
    expect(normal).toContain('id="terms"');
    expect(normal).toContain("cursor-pointer");
    expect(normal).not.toContain("aria-invalid");

    const invalid = renderToStaticMarkup(
      createElement(Checkbox, { id: "terms", invalid: true, checked: true }),
    );
    expect(invalid).toContain('aria-invalid="true"');
    expect(invalid).toContain('aria-checked="true"');
    expect(invalid).toContain("<svg");
  });
});
