import { readFileSync } from "node:fs";
import { join } from "node:path";

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import {
  ResponsiveModal,
  ResponsiveModalContent,
  ResponsiveModalTrigger,
} from "../src/responsive-modal";

describe("ResponsiveModal (SSR y encapisulado de Radix)", () => {
  it("renderiza un trigger accesible cerrado por defecto sin tocar window en SSR", () => {
    const html = renderToStaticMarkup(
      createElement(ResponsiveModal, {
        children: [
          createElement(
            ResponsiveModalTrigger,
            { key: "trigger", className: "lg:hidden" },
            createElement("span", null, "Filtros"),
          ),
          createElement(
            ResponsiveModalContent,
            { key: "content", title: "Filtros", subtitle: "Categoría y precio máximo" },
            createElement("p", null, "Contenido"),
          ),
        ],
      }),
    );

    expect(html).toContain('type="button"');
    expect(html).toContain('aria-haspopup="dialog"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain("lg:hidden");
    expect(html).toContain("Filtros");
    expect(html).not.toContain("Contenido");
  });

  it("marca aria-expanded=true al abrir y no falla en SSR con el portal sin montar", () => {
    const html = renderToStaticMarkup(
      createElement(ResponsiveModal, {
        open: true,
        children: [
          createElement(ResponsiveModalTrigger, { key: "trigger" }, "Filtros"),
          createElement(
            ResponsiveModalContent,
            { key: "content", title: "Filtros", height: "full" },
            createElement("p", null, "Contenido"),
          ),
        ],
      }),
    );

    expect(html).toContain('aria-expanded="true"');
    expect(html).not.toContain("Contenido");
  });

  it("usa tokens semánticos sin hex fijos, aria-modal y primitivas de @radix-ui/react-dialog", () => {
    const source = readFileSync(join(__dirname, "../src/responsive-modal.tsx"), "utf8");
    const indexSource = readFileSync(join(__dirname, "../src/index.ts"), "utf8");
    const packageJson = JSON.parse(
      readFileSync(join(__dirname, "../package.json"), "utf8"),
    ) as { exports: Record<string, string>; dependencies: Record<string, string> };

    expect(source).toContain("@radix-ui/react-dialog");
    expect(source).toContain('aria-modal="true"');
    expect(source).toContain("DialogPrimitive.Title");
    expect(source).toContain("DialogPrimitive.Description");
    expect(source).toContain("font-body");
    expect(source).not.toContain("font-heading");
    expect(source).toContain("var(--color-surface)");
    expect(source).toContain("var(--color-surface-2)");
    expect(source).toContain("var(--color-text)");
    expect(source).toContain("var(--color-text-muted)");
    expect(source).toContain("var(--color-border)");
    expect(source).toContain("var(--color-border-strong)");
    expect(source).toContain("var(--color-ring)");
    expect(source).toContain("var(--color-primary)");
    expect(source).toMatch(/lg:hidden/);
    expect(source).toContain("h-[90dvh]");
    expect(source).toMatch(/px-4 pt-4 pb-3 sm:px-5/);
    expect(source).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(source).not.toMatch(/lucide-react|tw-animate-css|from "vaul"/);
    expect(source).not.toContain("window.");
    expect(source).not.toContain("matchMedia");
    expect(source).not.toContain("useIsMobile");
    expect(source).not.toContain("isMobile");

    expect(indexSource).toContain('from "./responsive-modal"');
    expect(indexSource).toContain("ResponsiveModalContent");
    expect(packageJson.exports["./responsive-modal"]).toBe("./src/responsive-modal.tsx");
    expect(Object.keys(packageJson.dependencies).sort()).toEqual(
      [
        "@radix-ui/react-alert-dialog",
        "@radix-ui/react-checkbox",
        "@radix-ui/react-dialog",
        "@radix-ui/react-popover",
        "@radix-ui/react-select",
        "@radix-ui/react-slot",
        "@radix-ui/react-switch",
        "@radix-ui/react-tabs",
        "@tucatalogo/themes",
        "class-variance-authority",
        "clsx",
        "tailwind-merge",
      ].sort(),
    );
  });
});
