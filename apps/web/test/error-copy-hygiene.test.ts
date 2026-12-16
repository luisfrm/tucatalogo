import { describe, expect, it } from "vitest";

/**
 * Guard de higiene del mapa único de copy (#59):
 * - los mapas locales de web/commercial/console ya no existen en `apps/*`;
 * - las apps no definen su propio `describeApiError`;
 * - la resolución de copy de las tres apps no devuelve el `.message` crudo
 *   del error del API.
 */
const appSources = import.meta.glob<string>(
  [
    "../app/**/*.{ts,tsx}",
    "../../commercial/app/**/*.{ts,tsx}",
    "../../console/app/**/*.{ts,tsx}",
  ],
  { query: "?raw", import: "default", eager: true },
);

const RESOLVER_SOURCES = import.meta.glob<string>(
  [
    "../app/lib/panel-feedback.ts",
    "../../console/app/lib/errors.ts",
    "../../commercial/app/features/signup/messages.ts",
  ],
  { query: "?raw", import: "default", eager: true },
);

function lineNumber(source: string, index: number): number {
  return source.slice(0, index).split("\n").length;
}

describe("higiene del copy de errores en apps/*", () => {
  it("encuentra fuentes de las tres apps", () => {
    const files = Object.keys(appSources);
    expect(files.some((file) => file.startsWith("../app/"))).toBe(true);
    expect(files.some((file) => file.includes("commercial"))).toBe(true);
    expect(files.some((file) => file.includes("console"))).toBe(true);
  });

  it("no quedan mapas locales ni describeApiError en las apps", () => {
    const violations: string[] = [];
    const pattern =
      /\b(PANEL_ERROR_MESSAGES|PANEL_SUCCESS_MESSAGES|SLUG_REASON_MESSAGES|REASON_MESSAGES|REASON_FIELDS|describeApiError)\b/g;
    for (const [file, source] of Object.entries(appSources)) {
      for (const match of source.matchAll(pattern)) {
        violations.push(`${file}:${lineNumber(source, match.index ?? 0)} → ${match[0]}`);
      }
    }
    expect(violations, violations.join("\n")).toEqual([]);
  });

  it("los resolvedores de las tres apps no devuelven el message crudo del API", () => {
    const violations: string[] = [];
    const pattern = /\b(?:return\s+[^;\n]*\.message\b|message\s*:\s*(?:error|shape)\.message\b)/g;
    for (const [file, source] of Object.entries(RESOLVER_SOURCES)) {
      for (const match of source.matchAll(pattern)) {
        violations.push(`${file}:${lineNumber(source, match.index ?? 0)} → ${match[0]}`);
      }
    }
    expect(violations, violations.join("\n")).toEqual([]);
    expect(Object.keys(RESOLVER_SOURCES)).toHaveLength(3);
  });
});
