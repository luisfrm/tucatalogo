// AI Factory: puente con Antigravity CLI (agy) para el agente dev-agy.
//
//   node .factory/bin/agy-dev.mjs run    --tarea <t> --ronda <n> --ruta <carpeta> --texto <archivo> [--sin-esperar si]
//   node .factory/bin/agy-dev.mjs wait   --tarea <t> --ronda <n> [--max <segundos>]
//   node .factory/bin/agy-dev.mjs pr     --tarea <t> --base <rama> --title "<título>" --body-file <archivo> [--aceptar <archivo,...>] [--metricas <archivo>]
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
//
// Sistemas operativos (el mismo script, sin configurar nada):
//   Windows      agy se lanza con PowerShell (Start-Process, viene con Windows) en una consola oculta propia.
//                Así sigue vivo si se corta la espera y sus comandos no abren ventanas. agy puede estar
//                instalado como .exe, .cmd o .ps1 (se busca con where.exe).
//   Linux/macOS  agy se lanza como proceso independiente (nueva sesión, sin terminal). No hay ventanas
//                que ocultar. Solo hace falta `agy` en el PATH.
//   En todos: la salida de agy va a archivos, la espera comprueba cada 5 s si el proceso sigue vivo, y
//   las rutas guardadas son de esa PC (.factory/state/ no va a git), así que el repo sirve igual en
//   cualquier sistema.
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
const dirtyFiles = (ruta) => git(ruta, "status", "--porcelain").stdout.split(/\r?\n/).filter(Boolean).map((l) => l.slice(3).replace(/^"|"$/g, ""));
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; } };

function worktrees() {
  return git(ROOT, "worktree", "list", "--porcelain").stdout.split(/\r?\n/).filter((l) => l.startsWith("worktree ")).map((l) => norm(l.slice(9)));
}

// Lanza agy como proceso independiente (sigue trabajando aunque se corte la espera) y devuelve su PID.
// En Windows se lanza con Start-Process en una consola OCULTA propia: los comandos que agy ejecuta la
// heredan y no abren ventanas de PowerShell. (Con un proceso "detached" sin consola, cada comando de agy
// abría su propia ventana.)
function winQuote(a) {
  if (a && !/[\s"]/.test(a)) return a;
  return `"${a.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/, "$1$1")}"`;
}
function launchAgy(args, cwd, outFile, logFile) {
  if (process.platform !== "win32") {
    const out = fs.openSync(outFile, "w"), log = fs.openSync(logFile, "w");
    const child = spawn("agy", args, { cwd, detached: true, stdio: ["ignore", out, log] });
    child.on("error", (e) => fail(`no se pudo lanzar agy: ${e.message}`));
    child.unref();
    return child.pid;
  }
  const w = spawnSync("where.exe", ["agy"], { encoding: "utf8" });
  const found = (w.stdout || "").split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
  if (!found.length) fail("no encuentro agy en el PATH. Ábrelo una vez en una terminal para comprobar que funciona.");
  let file = found.find((f) => /\.exe$/i.test(f)) || found.find((f) => /\.(cmd|bat)$/i.test(f));
  let argLine = args.map(winQuote).join(" ");
  if (!file) {
    const ps = found.find((f) => /\.ps1$/i.test(f));
    file = ps ? "powershell.exe" : found[0];
    if (ps) argLine = `-NoProfile -ExecutionPolicy Bypass -File ${winQuote(ps)} ${argLine}`;
  }
  const lit = (x) => `'${String(x).replace(/'/g, "''")}'`;
  const script = `$p = Start-Process -FilePath ${lit(file)} -ArgumentList ${lit(argLine)} -WorkingDirectory ${lit(cwd)} `
    + `-WindowStyle Hidden -RedirectStandardOutput ${lit(outFile)} -RedirectStandardError ${lit(logFile)} -PassThru; $p.Id`;
  const r = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand",
    Buffer.from(script, "utf16le").toString("base64")], { encoding: "utf8", windowsHide: true });
  const pid = Number((r.stdout || "").trim().split(/\r?\n/).pop());
  if (r.status !== 0 || !pid) fail(`no se pudo lanzar agy:\n${(r.stderr || r.stdout || "").trim()}`);
  return pid;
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
  if (n === 1) meta.ajenos = dirtyFiles(ruta); // lo que ya estaba sin commitear antes de agy (tuyo, no de la tarea)
  const pid = launchAgy(args, ruta, p.out, p.log);
  await sleep(300);
  fs.writeFileSync(p.pid, JSON.stringify({ pid, inicio: new Date().toISOString() }) + "\n");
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
  const forbidden = new Set(["main", "master", PROD]);
  forbidden.delete(BASE); // la rama base del proyecto siempre se puede usar, aunque sea main o master
  if (forbidden.has(base)) fail(`no se crean PRs contra ${base}: es una rama protegida distinta de la base (${BASE}).`);
  const ruta = meta.ruta;
  const rama = git(ruta, "branch", "--show-current").stdout.trim();
  if (!rama) fail("la carpeta de la tarea no está en ninguna rama.");
  if (PROTECTED.has(rama)) fail(`la tarea está en la rama protegida ${rama}: no hago push.`);
  // Solo cuentan los cambios sin commitear que NO estaban antes de que agy empezara: esos son de agy.
  // Los tuyos (los que ya había, o los que el dueño confirma con --aceptar) se ignoran: el push solo sube commits.
  const aceptados = new Set([...(meta.ajenos || []), ...String(opt.aceptar || "").split(",").map((x) => x.trim()).filter(Boolean)]);
  const nuevos = dirtyFiles(ruta).filter((f) => !aceptados.has(f));
  if (nuevos.length) fail(`hay cambios sin commitear que no estaban antes de que agy empezara (pueden ser de agy):\n  ${nuevos.join("\n  ")}\n`
    + `Si son de la tarea, que agy los commitee (ronda nueva). Si son del dueño y no de la tarea, repite con --aceptar ${nuevos.join(",")}`);
  if (aceptados.size && dirtyFiles(ruta).length) console.log(`Ignoro cambios sin commitear que no son de la tarea: ${dirtyFiles(ruta).filter((f) => aceptados.has(f)).join(", ")}`);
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
  let number;
  if (info && info.state === "OPEN") {
    const e = gh("pr", "edit", String(info.number), "--title", title, "--body-file", body);
    if (e.status !== 0) fail(`no se pudo actualizar la PR #${info.number}:\n${(e.stderr || e.stdout).trim()}`);
    console.log(`PR actualizada: ${info.url}`);
    number = info.number;
  } else {
    const c = gh("pr", "create", "--base", base, "--title", title, "--body-file", body);
    if (c.status !== 0) fail(`no se pudo crear la PR:\n${(c.stderr || c.stdout).trim()}`);
    const url = c.stdout.trim().split(/\r?\n/).pop();
    console.log(`PR creada: ${url}`);
    number = Number((url.match(/\/pull\/(\d+)/) || [])[1]);
  }
  if (opt.metricas) publishMetrics(t, meta, number, path.resolve(ROOT, opt.metricas), gh);
}

// Comentario de métricas: el bloque que dio el orquestador, con los tokens de agy sumados. Una sola vez por PR.
function publishMetrics(t, meta, number, file, gh) {
  if (!number) { console.log("Aviso: no sé el número de la PR; no publico las métricas."); return; }
  if (meta.metricas_publicadas === number) { console.log("Las métricas de esta PR ya estaban publicadas."); return; }
  if (!fs.existsSync(file)) fail(`no existe ${file}`);
  let tokens = 0;
  for (const r of meta.rondas) { try { tokens += JSON.parse(fs.readFileSync(files(t, r).out, "utf8").trim().split(/\r?\n/).pop()).usage?.total_tokens || 0; } catch { /* ronda sin respuesta */ } }
  const text = fs.readFileSync(file, "utf8").replace(/"tokens":\s*null/, `"tokens":${tokens || "null"}`);
  fs.writeFileSync(file, text);
  const r = gh("pr", "comment", String(number), "--body-file", file);
  if (r.status !== 0) { console.log(`Aviso: no se pudieron publicar las métricas:\n${(r.stderr || r.stdout).trim()}`); return; }
  meta.metricas_publicadas = number; writeMeta(t, meta);
  console.log(`Métricas publicadas en la PR #${number}${tokens ? ` (tokens de agy: ${tokens})` : ""}.`);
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
