import { describe, expect, it } from "vitest";

import { buttonVariants } from "../src/button";
import { badgeVariants } from "../src/badge";
import { cardVariants } from "../src/card";
import { checkboxVariants } from "../src/checkbox";
import { inputVariants } from "../src/input";
import { selectTriggerVariants } from "../src/select";
import { textareaVariants } from "../src/textarea";

const HEX_PATTERN = /#[0-9a-f]{3,8}\b/i;

function classesOf(variants: Parameters<typeof buttonVariants>[0] = {}) {
  return buttonVariants(variants);
}

describe("Button", () => {
  it("todas las variantes usan tokens, nunca hex", () => {
    const variants = [
      "primary",
      "secondary",
      "subtle",
      "ghost",
      "danger",
      "whatsapp",
      "link",
    ] as const;

    for (const variant of variants) {
      const classes = classesOf({ variant });
      expect(classes, variant).not.toMatch(HEX_PATTERN);
      expect(classes).toContain(`var(--color-`);
    }
  });

  it("declara hover, foco y disabled en todas las variantes", () => {
    for (const variant of ["primary", "secondary", "ghost", "danger"] as const) {
      const classes = classesOf({ variant });
      expect(classes).toContain("hover:");
      expect(classes).toContain("focus-visible:ring-2");
      expect(classes).toContain("var(--color-ring)");
      expect(classes).toContain("disabled:opacity-60");
    }
  });

  it("cumple 44px de alto mínimo en móvil", () => {
    for (const size of ["sm", "md", "lg", "icon"] as const) {
      const classes = classesOf({ size });
      const minHeight =
        size === "lg" ? "h-12" : size === "icon" ? "size-11" : "h-11";
      expect(classes, size).toContain(minHeight);
    }
  });

  it("usa el radio del tema", () => {
    expect(classesOf()).toContain("var(--radius-button)");
    expect(classesOf({ rounded: "md" })).toContain("var(--radius-md)");
  });

  it("permite variantes y tamaño por defecto", () => {
    const classes = classesOf();
    expect(classes).toContain("var(--color-primary)");
    expect(classes).toContain("var(--color-on-primary)");
    expect(classes).toContain("h-11");
  });
});

describe("Input", () => {
  it("usa tokens y estados hover, foco, inválido y disabled", () => {
    const classes = inputVariants();
    expect(classes).not.toMatch(HEX_PATTERN);
    expect(classes).toContain("var(--radius-input)");
    expect(classes).toContain("var(--color-border-strong)");
    expect(classes).toContain("hover:border-");
    expect(classes).toContain("focus-visible:border-2");
    expect(classes).toContain("focus-visible:border-[var(--color-primary)]");
    expect(classes).toContain("focus-visible:outline-none");
    expect(classes).not.toContain("focus-visible:ring-2");
    expect(classes).not.toContain("--color-ring");
    expect(classes).toContain("aria-[invalid=true]:border-[var(--color-danger)]");
    expect(classes).toContain("aria-[invalid=true]:focus-visible:border-[var(--color-danger)]");
    expect(classes).toContain("disabled:opacity-60");
  });

  it("cumple 44px de alto mínimo en móvil", () => {
    expect(inputVariants()).toContain("h-11");
    expect(inputVariants({ size: "lg" })).toContain("h-12");
  });

  it("mantiene 16px en móvil para evitar el zoom de iOS", () => {
    for (const size of ["sm", "md"] as const) {
      const classes = inputVariants({ size });
      expect(classes, size).toContain("text-base");
      expect(classes, size).toContain("sm:text-sm");
    }

    // `lg` ya vive en 16px: no debe arrastrar un salto en `sm:`.
    const large = inputVariants({ size: "lg" });
    expect(large).toContain("text-base");
    expect(large).not.toContain("sm:text-sm");
  });

  it("el output crudo de inputVariants no mezcla radios ni bordes en conflicto", () => {
    const defaultClasses = inputVariants();
    expect(defaultClasses).toContain("rounded-[var(--radius-input)]");
    expect(defaultClasses).not.toContain("var(--radius-search");
    expect(defaultClasses).toContain("border-[var(--color-border-strong)]");

    const subtle = inputVariants({ variant: "subtle" });
    expect(subtle).toContain("rounded-[var(--radius-input)]");
    expect(subtle).not.toContain("var(--radius-search");
    expect(subtle).toContain("border-[var(--color-border)]");
    expect(subtle).not.toContain("border-[var(--color-border-strong)]");

    const search = inputVariants({ variant: "search" });
    expect(search).toContain("rounded-[var(--radius-search)]");
    expect(search).not.toContain("var(--radius-input");
    expect(search).toContain("border-[var(--color-border-strong)]");
    expect(search).not.toContain("border-[var(--color-border)]");

    const invalid = inputVariants({ state: "invalid" });
    const plainBorderColors = invalid
      .split(" ")
      .filter((token) => token.startsWith("border-[var(--color"));
    expect(plainBorderColors).toEqual(["border-[var(--color-border-strong)]"]);
    expect(invalid).toContain("aria-[invalid=true]:border-[var(--color-danger)]");
    expect(invalid).not.toMatch(/(^|\s)border-\[var\(--color-danger\)\]/);
  });

  it("documenta que el output crudo de state:invalid exige aria-invalid=true", () => {
    // `inputVariants({ state: "invalid" })` does not emit a flat danger border:
    // it renders danger borders via `aria-[invalid=true]:...` selectors.
    const invalid = inputVariants({ state: "invalid" });
    expect(invalid).toContain("aria-[invalid=true]:border-[var(--color-danger)]");
    expect(invalid).toContain("aria-[invalid=true]:focus-visible:border-[var(--color-danger)]");
    expect(invalid).toMatch(/focus-visible:border-\[var\(--color-danger\)\]/);
    expect(invalid).not.toContain("ring-");
  });
});

describe("SelectTrigger", () => {
  it("uses semantic tokens and no raw hex colors", () => {
    const classes = selectTriggerVariants();
    expect(classes).not.toMatch(HEX_PATTERN);
    expect(classes).toContain("var(--color-");
    expect(classes).toContain("cursor-pointer");
    expect(classes).toContain("var(--color-border-strong)");
    expect(classes).toContain("var(--radius-md)");
  });

  it("declara hover, focus, invalid, disabled, and open-hit-test states", () => {
    const classes = selectTriggerVariants();
    expect(classes).toContain("hover:border-");
    expect(classes).toContain("focus-visible:border-2");
    expect(classes).toContain("focus-visible:border-[var(--color-primary)]");
    expect(classes).toContain("focus-visible:outline-none");
    expect(classes).not.toContain("focus-visible:ring-2");
    expect(classes).not.toContain("--color-ring");
    expect(classes).toContain("aria-[invalid=true]:border-[var(--color-danger)]");
    expect(classes).toContain("aria-[invalid=true]:focus-visible:border-[var(--color-danger)]");
    expect(classes).toContain("disabled:opacity-60");
    expect(classes).toContain("data-[state=open]:pointer-events-auto");
  });

  it("enforces 44px minimum height on mobile", () => {
    for (const size of ["sm", "md"] as const) {
      expect(selectTriggerVariants({ size }), size).toContain("h-11");
    }
    expect(selectTriggerVariants({ size: "lg" })).toContain("h-12");
  });

  it("keeps 16px on mobile to prevent iOS auto-zoom", () => {
    for (const size of ["sm", "md"] as const) {
      const classes = selectTriggerVariants({ size });
      expect(classes, size).toContain("text-base");
      expect(classes, size).toContain("sm:text-sm");
    }

    const large = selectTriggerVariants({ size: "lg" });
    expect(large).toContain("text-base");
    expect(large).not.toContain("sm:text-sm");
  });
});

describe("Checkbox", () => {
  it("uses semantic tokens, cursor-pointer, and accessible focus/invalid states", () => {
    const classes = checkboxVariants();
    expect(classes).not.toMatch(HEX_PATTERN);
    expect(classes).toContain("cursor-pointer");
    expect(classes).toContain("var(--color-primary)");
    expect(classes).toContain("var(--color-ring)");
    expect(classes).toContain("aria-[invalid=true]:border-[var(--color-danger)]");
    expect(classes).toContain("disabled:cursor-not-allowed");
  });
});

describe("Card, Badge y Textarea", () => {
  it("Card usa tokens semánticos sin hex", () => {
    const classes = cardVariants({ interactive: true });
    expect(classes).not.toMatch(HEX_PATTERN);
    expect(classes).toContain("var(--color-surface)");
    expect(classes).toContain("var(--shadow-sm)");
    expect(classes).toContain("var(--shadow-md)");
  });

  it("Badge usa tokens semánticos en todas sus variantes", () => {
    for (const variant of ["neutral", "primary", "accent", "success", "warning", "danger"] as const) {
      const classes = badgeVariants({ variant });
      expect(classes, variant).not.toMatch(HEX_PATTERN);
      expect(classes).toContain("var(--color-");
    }
  });

  it("Textarea mantiene 16px en móvil y tokens de foco/invalidez", () => {
    const classes = textareaVariants();
    expect(classes).not.toMatch(HEX_PATTERN);
    expect(classes).toContain("text-base");
    expect(classes).toContain("sm:text-sm");
    expect(classes).toContain("focus-visible:border-2");
    expect(classes).toContain("focus-visible:border-[var(--color-primary)]");
    expect(classes).toContain("focus-visible:outline-none");
    expect(classes).not.toContain("focus-visible:ring-2");
    expect(classes).not.toContain("--color-ring");
    expect(classes).toContain("aria-[invalid=true]:border-[var(--color-danger)]");
    expect(classes).toContain("aria-[invalid=true]:focus-visible:border-[var(--color-danger)]");
  });
});
