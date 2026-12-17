import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const packageDir = dirname(dirname(fileURLToPath(import.meta.url)));
const repoRoot = dirname(dirname(packageDir));

const DOUBLE_RADIUS_FALLBACK_PATTERN = /var\(--radius-(card|button|input|search),/g;

function collectSourceFiles(dir: string, acc: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === "build" || entry.name === ".react-router") {
      continue;
    }
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      collectSourceFiles(full, acc);
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      acc.push(full);
    }
  }
  return acc;
}

describe("token hygiene: no double radius fallbacks", () => {
  it("uses direct ExtraVar tokens without var(--radius-*, ...) fallbacks in packages/ui/src and apps/*/app", () => {
    const roots = [join(packageDir, "src")];
    const appsDir = join(repoRoot, "apps");
    for (const entry of readdirSync(appsDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const appDir = join(appsDir, entry.name, "app");
      try {
        readdirSync(appDir);
        roots.push(appDir);
      } catch {
        // App without `app/` directory (e.g. apps/api) is skipped.
      }
    }

    const files = roots.flatMap((root) => collectSourceFiles(root));
    expect(files.length).toBeGreaterThan(0);

    const violations: string[] = [];
    for (const file of files) {
      const source = readFileSync(file, "utf8");
      const lines = source.split("\n");
      lines.forEach((line, index) => {
        if (DOUBLE_RADIUS_FALLBACK_PATTERN.test(line)) {
          violations.push(`${relative(repoRoot, file)}:${index + 1}: ${line.trim()}`);
        }
        DOUBLE_RADIUS_FALLBACK_PATTERN.lastIndex = 0;
      });
    }

    expect(violations, violations.join("\n")).toEqual([]);
  });
});
