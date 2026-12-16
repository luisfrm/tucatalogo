import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Button } from "../src/button";
import { Skeleton } from "../src/skeleton";

describe("Skeleton", () => {
  it("usa tokens semánticos, es aria-hidden y respeta reduced motion", () => {
    const html = renderToStaticMarkup(createElement(Skeleton, { className: "h-4 w-10" }));

    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain("bg-[var(--color-surface-2)]");
    expect(html).toContain("animate-pulse");
    expect(html).toContain("motion-reduce:animate-none");
    expect(html).toContain("h-4");
    expect(html).toContain("w-10");
    expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });
});

describe("Button loading con reduced motion", () => {
  it("el spinner se detiene con prefers-reduced-motion", () => {
    const html = renderToStaticMarkup(createElement(Button, { loading: true }, "Guardando"));

    expect(html).toContain("animate-spin");
    expect(html).toContain("motion-reduce:animate-none");
  });
});
