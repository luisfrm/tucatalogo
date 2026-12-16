import { describe, expect, it } from "vitest";

/**
 * Guard de higiene de navegación (issue #20, Fase 0).
 *
 * En `apps/*` el código de aplicación no puede construir URLs con
 * `new URL(request.url)` (los destinos de navegación salen de `documentPath`,
 * `documentUrl` o rutas fijas) ni crear redirects a mano con `new Response`
 * y cabecera `location`. Los tests quedan fuera del glob.
 *
 * Fase 3 amplía este guard (`.data` literal, `fetch(` y `window.location`).
 */
const appSources = import.meta.glob<string>(
  [
    "../app/**/*.{ts,tsx}",
    "../workers/**/*.ts",
    "../../commercial/app/**/*.{ts,tsx}",
    "../../commercial/workers/**/*.ts",
    "../../console/app/**/*.{ts,tsx}",
    "../../console/workers/**/*.ts",
  ],
  { query: "?raw", import: "default", eager: true },
);

function lineNumber(source: string, index: number): number {
  return source.slice(0, index).split("\n").length;
}

function responseCall(source: string, start: number): string {
  let depth = 0;
  for (let index = start; index < source.length; index += 1) {
    const char = source[index];
    if (char === "(") depth += 1;
    else if (char === ")") {
      depth -= 1;
      if (depth === 0) return source.slice(start, index + 1);
    }
  }
  return source.slice(start);
}

describe("higiene de navegación en apps/*", () => {
  it("encuentra fuentes de app de todas las apps", () => {
    const files = Object.keys(appSources);
    expect(files.some((file) => file.startsWith("../app/"))).toBe(true);
    expect(files.some((file) => file.includes("commercial"))).toBe(true);
    expect(files.some((file) => file.includes("console"))).toBe(true);
  });

  it("no usa new URL(request.url) fuera del helper normalizador", () => {
    const violations: string[] = [];
    const pattern = /\bnew\s+URL\s*\([^)]*\brequest\.url\b/g;

    for (const [file, source] of Object.entries(appSources)) {
      for (const match of source.matchAll(pattern)) {
        violations.push(`${file}:${lineNumber(source, match.index ?? 0)} → ${match[0]}`);
      }
    }

    expect(violations, violations.join("\n")).toEqual([]);
  });

  it("no crea redirects manuales con new Response y location", () => {
    const violations: string[] = [];

    for (const [file, source] of Object.entries(appSources)) {
      for (const match of source.matchAll(/\bnew\s+Response\s*\(/g)) {
        const start = match.index ?? 0;
        const call = responseCall(source, start);
        if (/\blocation\b/i.test(call)) {
          violations.push(`${file}:${lineNumber(source, start)} → new Response(... location ...)`);
        }
      }
    }

    expect(violations, violations.join("\n")).toEqual([]);
  });
});
