// AI Factory: métricas de agentes a partir de GitHub.
//
//   node .factory/bin/metricas.mjs informe [--desde AAAA-MM-DD] [--etiqueta-bug bug] [--limite 300]
//
// Lee los comentarios "ai-factory:metricas" (los deja quien crea cada PR; en `sin-pr` y en /versus, el
// orquestador en el issue) y añade lo que sale de GitHub: si la PR se mergeó, el CI de su rama (verde a la
// primera o no), su tamaño, la complejidad del issue (etiqueta complejidad:*), si se revirtió y si un bug la
// cita en los 30 días siguientes al merge. Saca tablas por agente y modelo: en general, por complejidad, por
// tipo, por riesgo, por revisor y por comparación. Las cuentas las hace este script, no un modelo.
// Necesita `gh` con sesión iniciada.
import { spawnSync } from "node:child_process";

const fail = (m) => { console.error(`AI Factory (métricas): ${m}`); process.exit(1); };
const args = process.argv.slice(2);
if (args[0] !== "informe") fail("uso: metricas.mjs informe [--desde AAAA-MM-DD] [--etiqueta-bug bug] [--limite 300]");
const opt = {};
for (let i = 1; i < args.length; i += 2) opt[args[i].replace(/^--/, "")] = args[i + 1];
const LIMIT = String(opt.limite || 300);
const DESDE = opt.desde ? Date.parse(opt.desde) : 0;
const BUG = opt["etiqueta-bug"] || "bug";
const MIN_N = 8;

function gh(...a) {
  const r = spawnSync("gh", a, { encoding: "utf8", maxBuffer: 128 * 1024 * 1024 });
  if (r.error) fail(`no se pudo ejecutar gh: ${r.error.message}`);
  if (r.status !== 0) fail(`gh ${a.slice(0, 3).join(" ")} falló:\n${(r.stderr || r.stdout).trim()}`);
  try { return JSON.parse(r.stdout || "[]"); } catch { fail("gh devolvió algo que no es JSON"); }
}
const BLOCK = /<!--\s*ai-factory:metricas v1\s*(\{.*?\})\s*-->/gs;
function blocks(text) {
  const out = [];
  for (const m of String(text || "").matchAll(BLOCK)) { try { out.push(JSON.parse(m[1])); } catch { /* bloque roto: se ignora */ } }
  return out;
}
const labelsOf = (x) => (x.labels || []).map((l) => l.name || l);
const complejidadDe = (issue) => (labelsOf(issue || {}).find((l) => /^complejidad:/.test(l)) || "").replace("complejidad:", "") || null;

const prs = gh("pr", "list", "--state", "all", "--limit", LIMIT, "--json",
  "number,title,body,state,mergedAt,createdAt,additions,deletions,headRefName,closingIssuesReferences,comments");
const issues = gh("issue", "list", "--state", "all", "--limit", LIMIT, "--json", "number,title,body,labels,createdAt,comments");
const issueBy = new Map(issues.map((i) => [i.number, i]));
const bugs = issues.filter((i) => labelsOf(i).includes(BUG));
const reverts = prs.filter((p) => /^revert/i.test(p.title));

function ciOf(branch) {
  if (!branch) return { primera: null };
  const r = spawnSync("gh", ["run", "list", "--branch", branch, "--limit", "30", "--json", "conclusion,createdAt,status"], { encoding: "utf8" });
  if (r.status !== 0) return { primera: null };
  let runs = [];
  try { runs = JSON.parse(r.stdout || "[]").filter((x) => x.status === "completed").sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)); } catch { return { primera: null }; }
  return { primera: runs.length ? runs[0].conclusion === "success" : null };
}

const rows = [];
for (const p of prs) {
  const bs = (p.comments || []).flatMap((c) => blocks(c.body));
  if (!bs.length) continue;
  const when = Date.parse(p.mergedAt || p.createdAt || 0);
  if (when < DESDE) continue;
  const ref = new RegExp(`#${p.number}\\b`);
  const merged = p.mergedAt ? Date.parse(p.mergedAt) : null;
  const revertida = reverts.some((r) => ref.test(`${r.title} ${r.body}`));
  const bug30 = merged ? bugs.some((i) => ref.test(`${i.title} ${i.body}`) && Date.parse(i.createdAt) > merged && Date.parse(i.createdAt) - merged < 30 * 864e5) : false;
  const issue = (p.closingIssuesReferences || []).map((r) => issueBy.get(r.number)).find(Boolean);
  const ci = ciOf(p.headRefName);
  const resultado = p.state === "MERGED" ? "merged" : p.state === "CLOSED" ? "cerrada" : "abierta";
  for (const b of bs) rows.push({ ...b, pr: p.number, resultado, ci_primera: ci.primera, lineas: (p.additions || 0) + (p.deletions || 0),
    complejidad: complejidadDe(issue) || b.complejidad || null, revertida, bug30 });
}
for (const i of issues) for (const c of i.comments || []) for (const b of blocks(c.body)) {
  if (Date.parse(c.createdAt || i.createdAt || 0) < DESDE) continue;
  if (rows.some((r) => r.tarea === b.tarea && r.agente === b.agente && r.modelo === b.modelo && JSON.stringify(r.comparacion) === JSON.stringify(b.comparacion))) continue;
  rows.push({ ...b, pr: null, resultado: b.comparacion ? "comparacion" : "entregada", ci_primera: null, lineas: null,
    complejidad: b.complejidad || complejidadDe(i), revertida: false, bug30: false });
}
if (!rows.length) { console.log("No hay métricas todavía: se registran al crear cada PR (comentario ai-factory:metricas)."); process.exit(0); }

const pct = (a, n) => (n ? `${Math.round((100 * a) / n)} %` : "-");
const avg = (xs) => { const v = xs.filter((x) => typeof x === "number"); return v.length ? (v.reduce((s, x) => s + x, 0) / v.length).toFixed(1) : "-"; };
const med = (xs) => { const v = xs.filter((x) => typeof x === "number").sort((a, b) => a - b); return v.length ? String(v[Math.floor(v.length / 2)]) : "-"; };
const graves = (r) => (r.hallazgos ? (r.hallazgos.bloqueante ?? r.hallazgos.blocker ?? 0) + (r.hallazgos.alto ?? r.hallazgos.major ?? 0) : null);
function table(title, keyOf, list) {
  const groups = new Map();
  for (const r of list) { const k = keyOf(r); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); }
  console.log(`\n### ${title}\n`);
  console.log("| Grupo | n | APTO 1.ª | Rondas (media) | Bloqueante+alto / tarea | BLOCKED / tarea | CI verde 1.ª | Duración (mediana, min) | Tokens (mediana) | Líneas (mediana) | Revert o bug en 30 días |");
  console.log("|---|---|---|---|---|---|---|---|---|---|---|");
  for (const [k, g] of [...groups].sort((a, b) => b[1].length - a[1].length)) {
    const ci = g.filter((r) => typeof r.ci_primera === "boolean");
    const merged = g.filter((r) => r.resultado === "merged");
    console.log(`| ${k}${g.length < MIN_N ? " ⚠ pocos datos" : ""} | ${g.length} | ${pct(g.filter((r) => r.apto_ronda1).length, g.length)} | ${avg(g.map((r) => r.rondas))} | ${avg(g.map(graves))} | ${avg(g.map((r) => r.blocked))} | ${pct(ci.filter((r) => r.ci_primera).length, ci.length)} | ${med(g.map((r) => r.duracion_min))} | ${med(g.map((r) => r.tokens))} | ${med(g.map((r) => r.lineas))} | ${pct(merged.filter((r) => r.revertida || r.bug30).length, merged.length)} |`);
  }
}
console.log(`## Métricas de la AI Factory (${rows.length} registros${opt.desde ? ` desde ${opt.desde}` : ""})`);
console.log(`Con menos de ${MIN_N} registros en un grupo, no saques conclusiones (⚠). Compara dentro del mismo nivel de complejidad.`);
const who = (r) => `${r.agente} · \`${r.modelo || "?"}\``;
table("Por agente y modelo", who, rows);
table("Por agente y modelo, según la complejidad", (r) => `${r.complejidad || "sin nivel"} — ${who(r)}`, rows);
table("Por agente y modelo, según el tipo de tarea", (r) => `${r.tipo || "?"} — ${who(r)}`, rows);
table("Por agente y modelo, según el riesgo", (r) => `${r.riesgo || "?"} — ${who(r)}`, rows);

const rev = new Map();
for (const r of rows) for (const [n, m] of [[r.revisor, r.revisor_modelo], [r.revisor2, r.revisor2_modelo]]) {
  if (!n) continue;
  const k = `${n} · \`${m || "?"}\``;
  if (!rev.has(k)) rev.set(k, { n: 0, h: 0, d: 0 });
  const o = rev.get(k); o.n++; o.h += r.hallazgos ? Object.values(r.hallazgos).reduce((s, x) => s + (x || 0), 0) : 0; o.d += r.hallazgos_descartados || 0;
}
if (rev.size) {
  console.log("\n### Revisores\n\n| Revisor | Tareas | Hallazgos / tarea | Descartados |\n|---|---|---|---|");
  for (const [k, o] of rev) console.log(`| ${k}${o.n < MIN_N ? " ⚠ pocos datos" : ""} | ${o.n} | ${(o.h / o.n).toFixed(1)} | ${pct(o.d, o.h)} |`);
}
const cmps = new Map();
for (const r of rows) if (r.comparacion?.id) { if (!cmps.has(r.comparacion.id)) cmps.set(r.comparacion.id, []); cmps.get(r.comparacion.id).push(r); }
if (cmps.size) {
  console.log("\n### Comparaciones (/versus)\n\n| Comparación | Tipo | Complejidad | Sintética | Participantes (APTO 1.ª · rondas · bloqueante+alto) | Ganador |\n|---|---|---|---|---|---|");
  for (const [id, g] of cmps) {
    const parts = g.map((r) => `${who(r)} (${r.apto_ronda1 ? "sí" : "no"} · ${r.rondas ?? "-"} · ${graves(r) ?? "-"})`).join("<br>");
    const win = g.find((r) => r.comparacion.ganador);
    console.log(`| ${id} | ${g[0].tipo || "?"} | ${g[0].complejidad || "-"} | ${g[0].comparacion.sintetica ? "sí" : "no"} | ${parts} | ${win ? who(win) : "-"} |`);
  }
}
