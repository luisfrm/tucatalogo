import { readFileSync } from "node:fs";
import { join } from "node:path";

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Popover, type PopoverProps } from "../src/popover";

describe("Popover (single parameterized component)", () => {
  it("renders an accessible trigger and keeps content closed by default", () => {
    const props: PopoverProps = {
      trigger: "Filtros",
      triggerClassName: "min-h-10",
      contentLabel: "Filtros",
      children: createElement("p", null, "Contenido"),
    };
    const html = renderToStaticMarkup(createElement(Popover, props));

    expect(html).toContain('type="button"');
    expect(html).toContain('aria-haspopup="dialog"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain("Filtros");
    expect(html).toContain("min-h-10");
    expect(html).not.toContain("Contenido");
  });

  it("uses semantic theme tokens and keeps Radix primitives encapsulated", () => {
    const source = readFileSync(join(__dirname, "../src/popover.tsx"), "utf8");
    expect(source).toContain("@radix-ui/react-popover");
    expect(source).toContain("var(--color-surface)");
    expect(source).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });
});
