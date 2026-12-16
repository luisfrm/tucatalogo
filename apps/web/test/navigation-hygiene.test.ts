import { describe, expect, it } from "vitest";

/**
 * Guard de higiene de navegación y peticiones (issue #20, Fases 0 y 3).
 *
 * En `apps/*` el código de aplicación no puede:
 * - construir URLs con `new URL(request.url)` (usar `documentPath`/`documentUrl`
 *   de `@tucatalogo/shared` o rutas fijas `panelHref`/`storeHref`/`catalogHref`),
 * - crear redirects a mano con `new Response` y cabecera `location` (usar
 *   `redirect` de React Router o `redirectTo`/`redirectWithCookies`),
 * - escribir el sufijo `.data` como literal salvo el entry del worker que
 *   normaliza la request (los helpers normalizadores viven en `packages/shared`),
 * - llamar `fetch(` o `window.location` en componentes/rutas TSX (el navegador
 *   nunca llama al API; navegar es cosa de React Router).
 *
 * Los tests quedan fuera del glob. Los helpers normalizadores permitidos viven
 * fuera de `apps/*` (`packages/shared/src/libs/document-path.ts`).
 */
const appSources = import.meta.glob<string>(
  [
    "../app/**/*.{ts,tsx}",
    "../workers/**/*.ts",
    "../../commercial/app/**/*.{ts,tsx}",
    "../../commercial/workers/**/*.ts",
    "../../console/app/**/*.{ts,tsx}",
    "../../console/workers/**/*.ts",
    "../../api/src/**/*.ts",
  ],
  { query: "?raw", import: "default", eager: true },
);

const ALLOWED_DATA_LITERAL_FILES = [/(?:^|\/)workers\/app\.ts$/];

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

function isCommentLine(line: string): boolean {
  const trimmed = line.trim();
  return trimmed.startsWith("//") || trimmed.startsWith("/*") || trimmed.startsWith("*");
}

function withoutCommentLines(source: string): string {
  return source
    .split("\n")
    .map((line) => (isCommentLine(line) ? "" : line))
    .join("\n");
}

function isComponentOrRoute(file: string): boolean {
  return /\.tsx$/.test(file) || /(?:^|\/)components\//.test(file);
}

describe("higiene de navegación y peticiones en apps/*", () => {
  it("encuentra fuentes de app de todas las apps", () => {
    const files = Object.keys(appSources);
    expect(files.some((file) => file.startsWith("../app/"))).toBe(true);
    expect(files.some((file) => file.includes("commercial"))).toBe(true);
    expect(files.some((file) => file.includes("console"))).toBe(true);
    expect(files.some((file) => file.includes("api/src/"))).toBe(true);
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

  it("no escribe .data literal en código de app (salvo workers/app.ts permitido)", () => {
    const violations: string[] = [];
    const pattern = /(?<![\w"'`])(["'`])(?:\\.|(?!\1)[^\\\n])*\.data\b(?:\\.|(?!\1)[^\\\n])*\1/g;

    for (const [file, source] of Object.entries(appSources)) {
      if (ALLOWED_DATA_LITERAL_FILES.some((allowed) => allowed.test(file))) continue;
      const code = withoutCommentLines(source);
      for (const match of code.matchAll(pattern)) {
        violations.push(`${file}:${lineNumber(code, match.index ?? 0)} → ${match[0]}`);
      }
    }

    expect(violations, violations.join("\n")).toEqual([]);
  });

  it("no llama fetch() ni usa window.location en componentes/rutas", () => {
    const violations: string[] = [];

    for (const [file, source] of Object.entries(appSources)) {
      if (isComponentOrRoute(file)) {
        for (const match of source.matchAll(/\bfetch\s*\(/g)) {
          violations.push(`${file}:${lineNumber(source, match.index ?? 0)} → fetch(`);
        }
      }
      for (const match of source.matchAll(/\bwindow\.location\b/g)) {
        violations.push(`${file}:${lineNumber(source, match.index ?? 0)} → window.location`);
      }
    }

    expect(violations, violations.join("\n")).toEqual([]);
  });
});
