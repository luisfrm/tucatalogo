// AI Factory: guardia. Falla si se ejecuta dentro de un worktree enlazado.
// Úsala delante de lo pesado en el package.json de la raíz, p. ej.:
//   "test:e2e": "node .factory/bin/main-only.mjs && playwright test"
import { execSync } from "node:child_process";
import path from "node:path";

const rev = (arg) =>
  execSync(`git rev-parse --path-format=absolute ${arg}`, { encoding: "utf8" }).trim();

const gitDir = path.resolve(rev("--git-dir")).toLowerCase();
const commonDir = path.resolve(rev("--git-common-dir")).toLowerCase();

if (gitDir !== commonDir) {
  console.error(
    `AI Factory: este comando solo se ejecuta en el checkout principal (estás en un worktree: ${process.cwd()}).`
  );
  process.exit(1);
}
