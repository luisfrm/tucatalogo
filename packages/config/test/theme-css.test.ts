import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  THEME_EXTRA_VAR_KEYS,
  THEME_TOKEN_CSS_VARS,
  THEME_TOKEN_KEYS,
} from "../../themes/src/tokens";

const packageDir = dirname(dirname(fileURLToPath(import.meta.url)));

function read(...segments: string[]) {
  return readFileSync(join(packageDir, ...segments), "utf8");
}

const EXPLICIT_THEME_CSS_EXTRA_OVERLAP = [
  "--color-surface-container",
  "--color-surface-container-high",
  "--font-heading-weight",
  "--tracking-heading",
  "--radius-button",
  "--radius-card",
  "--radius-input",
  "--radius-search",
  "--hero-overlay",
] as const;

const EMITTER_ONLY_EXTRA_VARS = ["--font-mono", "--bg-home"] as const;

function extractDeclaredThemeVars(css: string): string[] {
  // Strip comments and @keyframes blocks before collecting top-level custom properties.
  const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const withoutKeyframes = withoutComments.replace(
    /@keyframes\s+[a-z0-9-]+\s*\{[\s\S]*?\n\s*\}/g,
    "",
  );
  const vars: string[] = [];
  for (const match of withoutKeyframes.matchAll(/^\s*(--[a-z0-9-]+)\s*:/gm)) {
    const name = match[1]!;
    if (!name.startsWith("--animate-")) {
      vars.push(name);
    }
  }
  return vars;
}

function checkThemeCssSync(
  css: string,
  contractVars: readonly string[],
  allowedOverlap: readonly string[],
) {
  const declared = extractDeclaredThemeVars(css);
  const counts = new Map<string, number>();
  for (const name of declared) {
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  const duplicateVars = [...counts.entries()]
    .filter(([, count]) => count > 1)
    .map(([name]) => name);

  const declaredSet = new Set(declared);
  const contractSet = new Set(contractVars);
  const overlapSet = new Set(allowedOverlap);

  const missingContract = contractVars.filter((name) => !declaredSet.has(name));
  const missingAllowedExtras = allowedOverlap.filter((name) => !declaredSet.has(name));
  const unknownVars = [...declaredSet].filter(
    (name) => !contractSet.has(name) && !overlapSet.has(name),
  );

  return {
    missingContract,
    missingAllowedExtras,
    unknownVars,
    duplicateVars,
  };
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

describe("tailwind/theme.css: drawer lateral del carrito (#117)", () => {
  const css = read("tailwind", "theme.css");

  it("define drawer-in/out de 250ms con translate horizontal y sin fade ni escala", () => {
    expect(css).toContain("--animate-drawer-in:");
    expect(css).toContain("--animate-drawer-out:");

    const declarations = css.match(/--animate-drawer-[a-z-]+:\s*[^;]+;/g) ?? [];
    expect(declarations.length).toBe(2);
    for (const declaration of declarations) {
      const duration = declaration.match(/(\d+)ms/);
      expect(duration, declaration).not.toBeNull();
      expect(Number(duration![1]), declaration).toBe(250);
    }

    const inKeyframes = css.match(/@keyframes drawer-in\s*\{[\s\S]*?\n  \}/)?.[0] ?? "";
    expect(inKeyframes).toContain("translate: 100% 0");
    expect(inKeyframes).toContain("translate: 0 0");
    expect(inKeyframes).not.toContain("opacity:");
    expect(inKeyframes).not.toContain("scale:");
    expect(inKeyframes).not.toContain("transform:");

    const outKeyframes = css.match(/@keyframes drawer-out\s*\{[\s\S]*?\n  \}/)?.[0] ?? "";
    expect(outKeyframes).toContain("translate: 0 0");
    expect(outKeyframes).toContain("translate: 100% 0");
    expect(outKeyframes).not.toContain("opacity:");
    expect(outKeyframes).not.toContain("scale:");
    expect(outKeyframes).not.toContain("transform:");
  });
});

describe("tailwind/theme.css: sincronía con el contrato de themes", () => {
  const css = read("tailwind", "theme.css");
  const contractCssVars = THEME_TOKEN_KEYS.map((key) => THEME_TOKEN_CSS_VARS[key]);

  it("declara los 31 tokens del contrato y el solape explícito de ExtraVars sin duplicados ni huérfanos", () => {
    expect([...EXPLICIT_THEME_CSS_EXTRA_OVERLAP, ...EMITTER_ONLY_EXTRA_VARS].sort()).toEqual(
      [...THEME_EXTRA_VAR_KEYS].sort(),
    );

    const sync = checkThemeCssSync(
      css,
      contractCssVars,
      EXPLICIT_THEME_CSS_EXTRA_OVERLAP,
    );
    expect(sync).toEqual({
      missingContract: [],
      missingAllowedExtras: [],
      unknownVars: [],
      duplicateVars: [],
    });
  });

  it("falla si se renombra o añade un token en el contrato o en theme.css sin actualizar el otro", () => {
    const driftedContract = checkThemeCssSync(
      css,
      [...contractCssVars, "--color-new-token"],
      EXPLICIT_THEME_CSS_EXTRA_OVERLAP,
    );
    expect(driftedContract.missingContract).toEqual(["--color-new-token"]);

    const renamedCss = css.replace("--color-primary:", "--color-brand-primary:");
    const driftedCss = checkThemeCssSync(
      renamedCss,
      contractCssVars,
      EXPLICIT_THEME_CSS_EXTRA_OVERLAP,
    );
    expect(driftedCss.missingContract).toEqual(["--color-primary"]);
    expect(driftedCss.unknownVars).toEqual(["--color-brand-primary"]);
  });
});
