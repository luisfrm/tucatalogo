import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const packageDir = dirname(dirname(fileURLToPath(import.meta.url)));

function read(...segments: string[]) {
  return readFileSync(join(packageDir, ...segments), "utf8");
}

describe("tailwind/theme.css: animaciones del ResponsiveModal (#41)", () => {
  const css = read("tailwind", "theme.css");

  it("define las animaciones del modal en @theme (overlay, sheet móvil y diálogo escritorio)", () => {
    expect(css).toContain("--animate-modal-overlay-in:");
    expect(css).toContain("--animate-modal-overlay-out:");
    expect(css).toContain("--animate-modal-sheet-in:");
    expect(css).toContain("--animate-modal-sheet-out:");
    expect(css).toContain("--animate-modal-dialog-in:");
    expect(css).toContain("--animate-modal-dialog-out:");

    for (const name of [
      "modal-overlay-in",
      "modal-overlay-out",
      "modal-sheet-in",
      "modal-sheet-out",
      "modal-dialog-in",
      "modal-dialog-out",
    ]) {
      expect(css, name).toContain(`@keyframes ${name}`);
    }
  });

  it("anima con translate/scale y opacity, nunca con transform, y dura entre 280 y 400ms", () => {
    const declarations = css.match(/--animate-modal-[a-z-]+:\s*[^;]+;/g) ?? [];
    expect(declarations.length).toBe(6);
    for (const declaration of declarations) {
      const duration = declaration.match(/(\d+)ms/);
      expect(duration, declaration).not.toBeNull();
      const ms = Number(duration![1]);
      expect(ms, declaration).toBeGreaterThanOrEqual(280);
      expect(ms, declaration).toBeLessThanOrEqual(400);
    }

    const keyframes = css.slice(css.indexOf("@keyframes modal-overlay-in"));
    expect(keyframes).toContain("translate:");
    expect(keyframes).toContain("opacity:");
    expect(keyframes).toContain("scale:");
    expect(keyframes).not.toContain("transform:");
  });
});
