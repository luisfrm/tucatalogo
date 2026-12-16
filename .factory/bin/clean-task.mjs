// AI Factory: limpia lo que deja una tarea en .factory/state/ cuando ya está cerrada.
//
//   node .factory/bin/clean-task.mjs <tarea>          limpia una tarea (su worktree, sus archivos y sus filas)
//   node .factory/bin/clean-task.mjs --story <slug>   borra un borrador del PO ya convertido en issue
//   node .factory/bin/clean-task.mjs --list           muestra lo que hay y lo que sobra
//
// <tarea> es la clave de la tarea: el número del issue (6) o, si no hay issue, su slug (fix-login).
// Solo borra dentro de .factory/state/. El worktree lo quita con `git worktree remove` sin --force:
// si tiene cambios sin commitear, git se niega y no se borra nada.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const git = (...a) => spawnSync("git", a, { encoding: "utf8" });
const fail = (m) => { console.error(`AI Factory: ${m}`); process.exit(1); };

const top = git("rev-parse", "--show-toplevel");
if (top.status !== 0) fail("no estás dentro de un repo git.");
const gd = git("rev-parse", "--git-dir").stdout.trim();
const cd = git("rev-parse", "--git-common-dir").stdout.trim();
if (path.resolve(gd) !== path.resolve(cd)) fail("ejecútalo en la carpeta principal del proyecto, no en un worktree.");

const ROOT = top.stdout.trim();
const STATE = path.join(ROOT, ".factory", "state");
const SES = path.join(STATE, "sesiones.md");
const DIRS = ["dispatch", "reports", "reviews", "stories"];
const KEY = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function rows() {
  if (!fs.existsSync(SES)) return { lines: [], parsed: [] };
  const lines = fs.readFileSync(SES, "utf8").split(/\r?\n/);
  const parsed = lines.map((l, i) => {
    if (!/^\|/.test(l) || /^\|\s*-/.test(l)) return null;
    const c = l.split("|").slice(1, -1).map((s) => s.trim());
    if (!c.length || /^(tarea|issue)$/i.test(c[0])) return null;
    return { i, tarea: c[0].replace(/^#/, ""), worktree: c[4] || "" };
  }).filter(Boolean);
  return { lines, parsed };
}

function taskFiles(t) {
  const re = new RegExp(`^${esc(t)}(-\\d+(-[a-z0-9]+)?)?\\.md$`);
  const out = [];
  for (const d of DIRS) {
    const dir = path.join(STATE, d);
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir)) if (re.test(f)) out.push(path.join(dir, f));
  }
  const pr = path.join(STATE, `pr-${t}.md`);
  if (fs.existsSync(pr)) out.push(pr);
  return out;
}

const args = process.argv.slice(2);

if (args[0] === "--list") {
  const { parsed } = rows();
  const live = new Set(parsed.map((r) => r.tarea));
  console.log(`Tareas en sesiones.md: ${live.size ? [...live].join(", ") : "ninguna"}`);
  const orphans = [];
  for (const d of [...DIRS, "."]) {
    const dir = path.join(STATE, d);
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir)) {
      const full = path.join(dir, f);
      if (!fs.statSync(full).isFile() || !f.endsWith(".md") || (d === "." && !f.startsWith("pr-"))) continue;
      const key = (d === "." ? f.slice(3) : f).replace(/\.md$/, "").replace(/-\d+(-[a-z0-9]+)?$/, "");
      if (d === "stories" || !live.has(key)) orphans.push(path.relative(ROOT, full));
    }
  }
  console.log(orphans.length ? `Archivos sin tarea viva (o borradores del PO):\n  ${orphans.join("\n  ")}` : "No sobra ningún archivo.");
  const wt = git("worktree", "list", "--porcelain").stdout.split(/\r?\n/).filter((l) => l.startsWith("worktree ")).map((l) => l.slice(9)).slice(1);
  if (wt.length) {
    console.log("Worktrees:");
    for (const w of wt) {
      const inside = path.resolve(w).toLowerCase().startsWith(path.resolve(ROOT).toLowerCase() + path.sep);
      console.log(`  ${w}${inside ? "   <- DENTRO del proyecto: muévelo o quítalo" : ""}`);
    }
  } else console.log("Worktrees: ninguno.");
  process.exit(0);
}

if (args[0] === "--story") {
  const s = args[1];
  if (!s || !KEY.test(s)) fail("uso: clean-task.mjs --story <slug>");
  const f = path.join(STATE, "stories", `${s}.md`);
  if (!fs.existsSync(f)) fail(`no existe ${path.relative(ROOT, f)}.`);
  fs.rmSync(f);
  console.log(`Borrado ${path.relative(ROOT, f)}.`);
  process.exit(0);
}

const t = (args[0] || "").replace(/^#/, "");
if (!t || !KEY.test(t)) fail("uso: clean-task.mjs <tarea> | --story <slug> | --list");

const { lines, parsed } = rows();
const mine = parsed.filter((r) => r.tarea === t);
const trees = [...new Set(mine.map((r) => r.worktree).filter((w) => w && !/^(principal|-)$/i.test(w)))];

for (const w of trees) {
  if (!fs.existsSync(w)) continue;
  const r = git("worktree", "remove", w);
  if (r.status !== 0) fail(`no se pudo quitar el worktree ${w} (no he borrado nada):\n${(r.stderr || r.stdout).trim()}`);
  console.log(`Worktree quitado: ${w}`);
}
git("worktree", "prune");

const files = taskFiles(t);
for (const f of files) fs.rmSync(f);
if (mine.length) {
  const drop = new Set(mine.map((r) => r.i));
  fs.writeFileSync(SES, lines.filter((_, i) => !drop.has(i)).join("\n"));
}
console.log(`Tarea ${t}: ${files.length} archivo(s) borrado(s), ${mine.length} fila(s) quitada(s) de sesiones.md.`);
if (!files.length && !mine.length && !trees.length) console.log("No había nada de esa tarea.");
