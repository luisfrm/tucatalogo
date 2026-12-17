// AI Factory: puente con Antigravity CLI (agy) para el agente dev-agy.
//
//   node .factory/bin/agy-dev.mjs run    --tarea <t> --ronda <n> --ruta <carpeta> --texto <archivo> [--sin-esperar si]
//   node .factory/bin/agy-dev.mjs wait   --tarea <t> --ronda <n> [--max <segundos>]
//   node .factory/bin/agy-dev.mjs pr     --tarea <t> --base <rama> --title "<título>" --body-file <archivo>
//   node .factory/bin/agy-dev.mjs estado --tarea <t>
//
// run    lanza agy en la carpeta de la tarea (la principal o su worktree), espera a que termine y muestra su
//        respuesta: UNA sola llamada por ronda. agy corre como proceso aparte: si la terminal que esperaba se
//        corta, agy sigue trabajando y `wait` recoge el resultado (no lo vuelve a lanzar).
//        Ronda 1: reglas de la fábrica + el texto. Rondas siguientes: solo el texto, en la MISMA conversación de agy.
// wait   vuelve a esperar una ronda ya lanzada (sin límite; con --max <segundos> dice EN_CURSO y sale con código 3).
// pr     comprueba que todo está commiteado, hace push de la rama de la tarea (nunca --force, nunca a ramas
//        protegidas) y crea o actualiza su PR (nunca contra main/master ni la rama de producción).
// estado muestra lo que se sabe de la tarea (carpeta, modelo, conversación, rondas).
//
// Se ejecuta siempre desde la carpeta principal del proyecto. Lo que guarda va a .factory/state/agy/.
// agy no obedece los permisos de opencode: configura los suyos (ver .factory/agy-permisos.json).
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const fail = (m, code = 1) => { console.error(`AI Factory (agy): ${m}`); process.exit(code); };
const git = (cwd, ...a) => spawnSync("git", a, { cwd, encoding: "utf8" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const top = git(process.cwd(), "rev-parse", "--show-toplevel");
if (top.status !== 0) fail("no estás dentro de un repo git.");
const ROOT = path.resolve(top.stdout.trim());
const gd = git(ROOT, "rev-parse", "--git-dir").stdout.trim();
const cd = git(ROOT, "rev-parse", "--git-common-dir").stdout.trim();
if (path.resolve(ROOT, gd) !== path.resolve(ROOT, cd)) fail("ejecútalo desde la carpeta principal del proyecto, no desde un worktree.");

const STATE = path.join(ROOT, ".factory", "state", "agy");
const KEY = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const norm = (p) => { const r = path.resolve(p); return process.platform === "win32" ? r.toLowerCase() : r; };

// ---------- argumentos ----------
const [cmd, ...rest] = process.argv.slice(2);
const opt = {};
for (let i = 0; i < rest.length; i++) {
  if (!rest[i].startsWith("--")) fail(`argumento inesperado: ${rest[i]}`);
  opt[rest[i].slice(2)] = rest[i + 1];
  i++;
}
const need = (k) => { if (!opt[k]) fail(`falta --${k}`); return opt[k]; };
const tarea = () => { const t = need("tarea").replace(/^#/, ""); if (!KEY.test(t)) fail("--tarea no válida"); return t; };
const ronda = () => { const n = need("ronda"); if (!/^\d+$/.test(n)) fail("--ronda debe ser un número"); return Number(n); };

// ---------- configuración ----------
function profileValue(key) {
  const f = path.join(ROOT, ".factory", "profile.md");
  if (!fs.existsSync(f)) return undefined;
  const m = fs.readFileSync(f, "utf8").match(new RegExp(`^-\\s*${key}:\\s*([^#\\r\\n]+?)\\s*(#.*)?$`, "m"));
  return m ? m[1].trim() : undefined;
}
function kitValue(key) {
  try { return JSON.parse(fs.readFileSync(path.join(ROOT, ".factory", "kit.json"), "utf8"))[key]; } catch { return undefined; }
}
const MODEL = profileValue("agy_modelo") || kitValue("agyModel") || "gemini-pro-orchestrator-neon";
const TIMEOUT = profileValue("agy_timeout") || "90m";
const BASE = profileValue("rama_base") || kitValue("base") || "develop";
const PROD = profileValue("rama_prod") || kitValue("prod") || "main";
const PROTECTED = new Set(["main", "master", "develop", BASE, PROD, ...(profileValue("ramas_protegidas") || "").split(",").map((s) => s.trim()).filter(Boolean)]);

const metaPath = (t) => path.join(STATE, `${t}.json`);
const readMeta = (t) => { try { return JSON.parse(fs.readFileSync(metaPath(t), "utf8")); } catch { return null; } };
const writeMeta = (t, m) => { fs.mkdirSync(STATE, { recursive: true }); fs.writeFileSync(metaPath(t), JSON.stringify(m, null, 2) + "\n"); };
const files = (t, n) => ({
  out: path.join(STATE, `${t}-${n}.json`),
  log: path.join(STATE, `${t}-${n}.log`),
  pid: path.join(STATE, `${t}-${n}-pid.json`),
});
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; } };

function worktrees() {
  return git(ROOT, "worktree", "list", "--porcelain").stdout.split(/\r?\n/).filter((l) => l.startsWith("worktree ")).map((l) => norm(l.slice(9)));
}

// Encuentra cómo lanzar agy (en Windows puede ser .exe, .cmd o .ps1).
function agyCommand(args) {
  if (process.platform !== "win32") return { file: "agy", args, shell: false };
  const w = spawnSync("where.exe", ["agy"], { encoding: "utf8" });
  const found = (w.stdout || "").split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  if (!found.length) fail("no encuentro agy en el PATH. Ábrelo una vez en una terminal para comprobar que funciona.");
  const exe = found.find((f) => /\.exe$/i.test(f));
  if (exe) return { file: exe, args, shell: false };
  const cmdf = found.find((f) => /\.(cmd|bat)$/i.test(f));
  if (cmdf) return { file: `"${cmdf}" ${args.map((a) => `"${a.replace(/"/g, '\\"')}"`).join(" ")}`, args: [], shell: true };
  const ps = found.find((f) => /\.ps1$/i.test(f));
  if (ps) return { file: "powershell.exe", args: ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", ps, ...args], shell: false };
  return { file: found[0], args, shell: false };
}

// ---------- run ----------
async function run() {
  const t = tarea(), n = ronda();
  const ruta = path.resolve(need("ruta"));
  const texto = path.resolve(ROOT, need("texto"));
  if (!fs.existsSync(ruta)) fail(`no existe la carpeta ${ruta}`);
  if (norm(ruta) !== norm(ROOT) && !worktrees().includes(norm(ruta))) fail(`${ruta} no es la carpeta principal ni un worktree de este repo.`);
  if (!fs.existsSync(texto)) fail(`no existe el archivo de texto ${texto}`);

  const meta = readMeta(t) || { tarea: t, ruta, modelo: MODEL, conversation_id: null, rondas: [] };
  if (norm(meta.ruta) !== norm(ruta)) fail(`la tarea ${t} trabaja en ${meta.ruta}, no en ${ruta}.`);
  for (const r of meta.rondas) {
    const p = files(t, r);
    if (fs.existsSync(p.pid) && alive(JSON.parse(fs.readFileSync(p.pid, "utf8")).pid)) fail(`agy sigue trabajando en la ronda ${r} de la tarea ${t}. Usa wait.`);
  }
  if (n > 1 && !meta.conversation_id) fail(`no tengo la conversación de agy de la tarea ${t}: la ronda 1 no terminó bien. Empieza de nuevo con --ronda 1.`);

  let prompt = fs.readFileSync(texto, "utf8");
  if (n === 1) {
    const reglas = path.join(ROOT, ".opencode", "skills", "ai-factory", "references", "agy-reglas.md");
    if (!fs.existsSync(reglas)) fail(`falta ${path.relative(ROOT, reglas)}. Actualiza la fábrica.`);
    prompt = `${fs.readFileSync(reglas, "utf8")}\n\n---\n\n# Tu encargo\n\n${prompt}`;
  }
  // El encargo va en un archivo dentro de la carpeta de trabajo (git lo ignora); agy lo lee desde ahí.
  const rel = path.join(".factory", "state", "agy", `${t}-${n}-encargo.md`);
  fs.mkdirSync(path.join(ruta, ".factory", "state", "agy"), { recursive: true });
  fs.writeFileSync(path.join(ruta, rel), prompt);

  const args = ["-p", `Lee el archivo ${rel.replace(/\\/g, "/")} (ruta relativa a la carpeta actual) y sigue exactamente sus instrucciones.`,
    "--output-format", "json", "--model", meta.modelo, "--print-timeout", TIMEOUT];
  if (n > 1) args.push("--conversation", meta.conversation_id);

  const p = files(t, n);
  fs.mkdirSync(STATE, { recursive: true });
  const out = fs.openSync(p.out, "w"), log = fs.openSync(p.log, "w");
  const c = agyCommand(args);
  const child = spawn(c.file, c.args, { cwd: ruta, detached: true, shell: c.shell, windowsHide: true, stdio: ["ignore", out, log] });
  child.on("error", (e) => fail(`no se pudo lanzar agy: ${e.message}`));
  await sleep(300);
  if (!child.pid) fail("no se pudo lanzar agy.");
  child.unref();
  fs.writeFileSync(p.pid, JSON.stringify({ pid: child.pid, inicio: new Date().toISOString() }) + "\n");
  if (!meta.rondas.includes(n)) meta.rondas.push(n);
  writeMeta(t, meta);
  console.log(`LANZADO tarea ${t} ronda ${n} (modelo ${meta.modelo}, carpeta ${ruta}).`);
  if (opt["sin-esperar"]) { console.log(`Recoge el resultado con: node .factory/bin/agy-dev.mjs wait --tarea ${t} --ronda ${n}`); return; }
  await waitFor(t, n, 0);
}

// ---------- wait ----------
async function wait() {
  const t = tarea(), n = ronda();
  await waitFor(t, n, Number(opt.max || 0) * 1000);
}

async function waitFor(t, n, max) {
  const p = files(t, n);
  if (!fs.existsSync(p.pid)) fail(`no hay ninguna ronda ${n} lanzada para la tarea ${t}.`);
  const { pid, inicio } = JSON.parse(fs.readFileSync(p.pid, "utf8"));
  const t0 = Date.now();
  while (alive(pid)) {
    if (max && Date.now() - t0 >= max) {
      const min = Math.round((Date.now() - Date.parse(inicio)) / 60000);
      console.log(`EN_CURSO: agy lleva ${min} min con la tarea ${t} (ronda ${n}). Recoge el resultado más tarde con wait.`);
      process.exit(3);
    }
    await sleep(5000);
  }
  await sleep(500);
  const raw = fs.existsSync(p.out) ? fs.readFileSync(p.out, "utf8").trim() : "";
  let res = null;
  try { res = JSON.parse(raw.split(/\r?\n/).filter(Boolean).pop() || ""); } catch { res = null; }
  if (!res) {
    const tail = fs.existsSync(p.log) ? fs.readFileSync(p.log, "utf8").trim().split(/\r?\n/).slice(-20).join("\n") : "";
    console.log(`FALLO: agy terminó sin respuesta.${tail ? `\nÚltimas líneas de su salida de errores:\n${tail}` : ""}`);
    process.exit(1);
  }
  const meta = readMeta(t);
  if (meta && res.conversation_id) { meta.conversation_id = res.conversation_id; writeMeta(t, meta); }
  const dur = res.duration_seconds ? `${Math.round(res.duration_seconds / 60)} min` : "?";
  console.log(`TERMINADO: status=${res.status} · conversación=${res.conversation_id ?? "?"} · duración=${dur} · tokens=${res.usage?.total_tokens ?? "?"}`);
  if (res.error) console.log(`Error: ${typeof res.error === "string" ? res.error : JSON.stringify(res.error)}`);
  console.log("--- RESPUESTA DE AGY ---");
  console.log((res.response || "").trim());
  process.exit(res.status === "SUCCESS" ? 0 : 1);
}

// ---------- pr ----------
function pr() {
  const t = tarea();
  const base = need("base"), title = need("title");
  const body = path.resolve(ROOT, need("body-file"));
  const meta = readMeta(t);
  if (!meta) fail(`no sé en qué carpeta trabaja la tarea ${t}.`);
  if (!fs.existsSync(body)) fail(`no existe ${body}`);
  if (["main", "master", PROD].includes(base)) fail(`no se crean PRs contra ${base}: esa la abre el dueño.`);
  const ruta = meta.ruta;
  const rama = git(ruta, "branch", "--show-current").stdout.trim();
  if (!rama) fail("la carpeta de la tarea no está en ninguna rama.");
  if (PROTECTED.has(rama)) fail(`la tarea está en la rama protegida ${rama}: no hago push.`);
  const dirty = git(ruta, "status", "--porcelain").stdout.trim();
  if (dirty) fail(`agy dejó cambios sin commitear en ${ruta}:\n${dirty}`);
  git(ruta, "fetch", "origin", base);
  const ahead = git(ruta, "rev-list", "--count", `origin/${base}..HEAD`);
  if (ahead.status === 0 && ahead.stdout.trim() === "0") fail(`la rama ${rama} no tiene commits nuevos respecto a origin/${base}.`);
  const push = git(ruta, "push", "-u", "origin", rama);
  if (push.status !== 0) fail(`el push de ${rama} falló (no uso --force):\n${(push.stderr || push.stdout).trim()}`);
  console.log(`Push hecho: ${rama}`);
  const gh = (...a) => spawnSync("gh", a, { cwd: ruta, encoding: "utf8" });
  const view = gh("pr", "view", rama, "--json", "number,url,state");
  let info = null;
  try { info = view.status === 0 ? JSON.parse(view.stdout) : null; } catch { info = null; }
  if (info && info.state === "OPEN") {
    const e = gh("pr", "edit", String(info.number), "--title", title, "--body-file", body);
    if (e.status !== 0) fail(`no se pudo actualizar la PR #${info.number}:\n${(e.stderr || e.stdout).trim()}`);
    console.log(`PR actualizada: ${info.url}`);
    return;
  }
  const c = gh("pr", "create", "--base", base, "--title", title, "--body-file", body);
  if (c.status !== 0) fail(`no se pudo crear la PR:\n${(c.stderr || c.stdout).trim()}`);
  console.log(`PR creada: ${c.stdout.trim().split(/\r?\n/).pop()}`);
}

// ---------- estado ----------
function estado() {
  const t = tarea();
  const meta = readMeta(t);
  if (!meta) { console.log(`No hay nada de la tarea ${t}.`); return; }
  console.log(`Tarea ${t} · carpeta ${meta.ruta} · modelo ${meta.modelo} · conversación ${meta.conversation_id ?? "(aún ninguna)"}`);
  for (const r of meta.rondas) {
    const p = files(t, r);
    const pid = fs.existsSync(p.pid) ? JSON.parse(fs.readFileSync(p.pid, "utf8")).pid : null;
    console.log(`  ronda ${r}: ${pid && alive(pid) ? "en curso" : fs.existsSync(p.out) && fs.statSync(p.out).size ? "terminada" : "sin respuesta"}`);
  }
}

if (cmd === "run") await run();
else if (cmd === "wait") await wait();
else if (cmd === "pr") pr();
else if (cmd === "estado") estado();
else fail("uso: agy-dev.mjs run|wait|pr|estado ... (mira la cabecera del archivo)");
