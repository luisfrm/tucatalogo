// AI Factory: limpia lo que deja una tarea en .factory/state/ cuando ya está cerrada.
//
//   node .factory/bin/clean-task.mjs <tarea>          limpia una tarea (su worktree, sus archivos y sus filas)
//   node .factory/bin/clean-task.mjs --story <slug>   borra un borrador del PO ya convertido en issue
//   node .factory/bin/clean-task.mjs --list           muestra lo que hay y lo que sobra
//   node .factory/bin/clean-task.mjs --orphans        borra lo que --list marca como sobrante (no los borradores del PO)
//
// <tarea> es la clave de la tarea: el número del issue (6) o, si no hay issue, su slug (fix-login).
// Solo borra dentro de .factory/state/. El worktree lo quita con `git worktree remove` sin --force:
// si tiene cambios sin commitear, git se niega y no se borra nada. Una carpeta que ya no es un worktree
// de git (quedó a medias, por ejemplo porque Windows tenía archivos bloqueados) se borra solo si está
// dentro de .factory/state/; si está fuera, se avisa y no se toca.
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
const DIRS = ["dispatch", "reports", "reviews", "stories", "agy", "comparaciones"];
const KEY = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const norm = (p) => { const r = path.resolve(p); return process.platform === "win32" ? r.toLowerCase() : r; };
const inside = (p, dir) => norm(p).startsWith(norm(dir) + path.sep);
const registered = () => new Set(git("worktree", "list", "--porcelain").stdout.split(/\r?\n/).filter((l) => l.startsWith("worktree ")).map((l) => norm(l.slice(9))));
const LOCK = "Si es por archivos en uso, cierra lo que use esa carpeta (editor, terminal, servidor de desarrollo, tests) y vuelve a ejecutarlo.";

function removeFolder(w, reg) {
  if (!fs.existsSync(w)) return true;
  if (reg.has(norm(w))) {
    const r = git("worktree", "remove", w);
    if (r.status !== 0) fail(`no se pudo quitar el worktree ${w} (no he borrado nada más):\n${(r.stderr || r.stdout).trim()}\n${LOCK}`);
    console.log(`Worktree quitado: ${w}`);
    return true;
  }
  if (!inside(w, STATE)) { console.log(`Aviso: ${w} ya no es un worktree de git y está fuera de .factory/state/: no lo toco.`); return false; }
  try { fs.rmSync(w, { recursive: true, force: true, maxRetries: 3, retryDelay: 300 }); }
  catch (e) { fail(`no se pudo borrar la carpeta ${w}: ${e.message}\n${LOCK}`); }
  console.log(`Carpeta huérfana borrada (ya no era un worktree): ${w}`);
  return true;
}

function orphanDirs(reg) {
  const dir = path.join(STATE, "worktrees");
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).map((f) => path.join(dir, f)).filter((f) => fs.statSync(f).isDirectory() && !reg.has(norm(f)));
}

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
  // también lo del revisor con agy de esa tarea (clave rev-<tarea>)
  const re = new RegExp(`^(rev-)?${esc(t)}(-\\d+(-[a-z0-9]+)?)?\\.(md|json|log)$`);
  const out = [];
  for (const d of DIRS) {
    const dir = path.join(STATE, d);
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir)) if (re.test(f)) out.push(path.join(dir, f));
  }
  for (const f of [`pr-${t}.md`, `metricas-${t}.md`]) if (fs.existsSync(path.join(STATE, f))) out.push(path.join(STATE, f));
  return out;
}

const args = process.argv.slice(2);

function orphanFiles(withStories) {
  const live = new Set(rows().parsed.map((r) => r.tarea));
  const orphans = [];
  for (const d of [...DIRS, "."]) {
    const dir = path.join(STATE, d);
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir)) {
      const full = path.join(dir, f);
      if (!fs.statSync(full).isFile() || !/\.(md|json|log)$/.test(f) || (d === "." && !/^(pr|metricas)-/.test(f))) continue;
      const key = (d === "." ? f.replace(/^(pr|metricas)-/, "") : f).replace(/\.(md|json|log)$/, "").replace(/-\d+(-[a-z0-9]+)?$/, "");
      if (d === "stories" ? withStories : !live.has(key)) orphans.push(full);
    }
  }
  return orphans;
}

if (args[0] === "--list") {
  const live = new Set(rows().parsed.map((r) => r.tarea));
  console.log(`Tareas en sesiones.md: ${live.size ? [...live].join(", ") : "ninguna"}`);
  const files = orphanFiles(false).map((f) => path.relative(ROOT, f));
  console.log(files.length ? `Archivos sin tarea viva:\n  ${files.join("\n  ")}` : "No sobra ningún archivo.");
  const stories = orphanFiles(true).filter((f) => path.basename(path.dirname(f)) === "stories").map((f) => path.relative(ROOT, f));
  if (stories.length) console.log(`Borradores del PO (bórralos con --story cuando el issue exista):\n  ${stories.join("\n  ")}`);
  const reg = registered();
  const od = orphanDirs(reg);
  if (od.length) console.log(`Carpetas huérfanas en .factory/state/worktrees (ya no son worktrees):\n  ${od.map((f) => path.relative(ROOT, f)).join("\n  ")}`);
  const wt = git("worktree", "list", "--porcelain").stdout.split(/\r?\n/).filter((l) => l.startsWith("worktree ")).map((l) => l.slice(9)).slice(1);
  if (wt.length) {
    console.log("Worktrees:");
    for (const w of wt) console.log(`  ${w}${inside(w, ROOT) ? "   <- DENTRO del proyecto: termina su tarea y límpiala" : ""}`);
  } else console.log("Worktrees: ninguno.");
  if (files.length || od.length) console.log("Para borrar los archivos sin tarea y las carpetas huérfanas: --orphans");
  process.exit(0);
}

if (args[0] === "--orphans") {
  const reg = registered();
  for (const d of orphanDirs(reg)) removeFolder(d, reg);
  const files = orphanFiles(false);
  for (const f of files) fs.rmSync(f);
  const wdir = path.join(STATE, "worktrees");
  if (fs.existsSync(wdir) && !fs.readdirSync(wdir).length) fs.rmdirSync(wdir);
  console.log(`${files.length} archivo(s) sin tarea borrado(s).${files.length ? "\n  " + files.map((f) => path.relative(ROOT, f)).join("\n  ") : ""}`);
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
if (!t || !KEY.test(t)) fail("uso: clean-task.mjs <tarea> | --story <slug> | --list | --orphans");

const { lines, parsed } = rows();
const mine = parsed.filter((r) => r.tarea === t);
const trees = [...new Set(mine.map((r) => r.worktree).filter((w) => w && !/^(principal|-)$/i.test(w)))];

const reg = registered();
for (const w of trees) removeFolder(w, reg);
git("worktree", "prune");

const files = taskFiles(t);
for (const f of files) fs.rmSync(f);
if (mine.length) {
  const drop = new Set(mine.map((r) => r.i));
  fs.writeFileSync(SES, lines.filter((_, i) => !drop.has(i)).join("\n"));
}
console.log(`Tarea ${t}: ${files.length} archivo(s) borrado(s), ${mine.length} fila(s) quitada(s) de sesiones.md.`);
if (!files.length && !mine.length && !trees.length) console.log("No había nada de esa tarea.");
