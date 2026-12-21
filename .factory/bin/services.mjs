#!/usr/bin/env node
// AI Factory: servicios locales que necesitan los tests del proyecto (Docker, una base de datos instalada,
// un emulador...). Lo que comprueba y cómo se arranca lo dice .factory/profile.md (sección "Servicios
// locales", la rellena /auditar), que es del dueño: ningún agente lo edita.
//
//   node .factory/bin/services.mjs                    comprueba todos los servicios del perfil
//   node .factory/bin/services.mjs --service <nombre>  comprueba uno
//   node .factory/bin/services.mjs --start <nombre>    lo enciende con el comando del perfil y espera a que
//                                                      responda; solo si el perfil lo permite para ese servicio
//
// En el perfil, por servicio (nombre en minúsculas, sin guiones bajos):
//   - service_<nombre>: <comando que sale con 0 solo si está encendido>   # lo necesitan: <qué comandos o tests>
//   - service_<nombre>_start: <comando para encenderlo>    # opcional; mejor un script del proyecto
//   - service_<nombre>_agent_start: no                     # yes = el orquestador puede usar --start sin preguntar
//   - service_<nombre>_wait: 180                           # segundos que --start espera a que responda (por defecto 180)
//
// Salida: una línea por servicio (OK / NO) y una final: "SERVICIOS: OK", "SERVICIOS: NO DISPONIBLES: <nombres>"
// o "SERVICIOS: ninguno configurado". Código 0 si todo está listo (o no hay ninguno), 1 si falta alguno,
// 2 si el perfil no permite arrancarlo o falta configuración.
// Los comandos se ejecutan tal cual, uno solo: se rechazan los compuestos (; & | < > ` $ y saltos de línea).
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const PROFILE = path.join(ROOT, ".factory", "profile.md");
const CHECK_TIMEOUT = 30_000;

const args = process.argv.slice(2);
const opt = {};
for (let i = 0; i < args.length; i++) {
  if (!args[i].startsWith("--")) { console.error(`argumento inesperado: ${args[i]}`); process.exit(2); }
  opt[args[i].slice(2)] = args[i + 1]; i++;
}

if (!fs.existsSync(PROFILE)) { console.error("No encuentro .factory/profile.md: ejecútalo desde la carpeta principal del proyecto."); process.exit(2); }
const entries = {};
for (const line of fs.readFileSync(PROFILE, "utf8").split(/\r?\n/)) {
  const m = line.match(/^-\s*(service_[a-z0-9-]+(?:_start|_agent_start|_wait)?):\s*([^#]*?)\s*(#\s*(.*))?$/);
  if (m) entries[m[1]] = { value: m[2].trim(), comment: (m[4] || "").trim() };
}
const services = Object.keys(entries)
  .map((k) => k.match(/^service_([a-z0-9-]+)$/)?.[1])
  .filter((n) => n && entries[`service_${n}`].value && !/TODO|VERIFICAR/.test(entries[`service_${n}`].value));

const unsafe = (c) => /[;&|<>`$\r\n]/.test(c);
function check(name) {
  const cmd = entries[`service_${name}`].value;
  if (unsafe(cmd)) return { ok: false, detalle: "el comando del perfil es compuesto; usa uno solo (o un script del proyecto)" };
  const r = spawnSync(cmd, { cwd: ROOT, shell: true, encoding: "utf8", timeout: CHECK_TIMEOUT, windowsHide: true });
  if (r.error?.code === "ETIMEDOUT") return { ok: false, detalle: `sin respuesta en ${CHECK_TIMEOUT / 1000} s` };
  if (r.status === 0) return { ok: true };
  const msg = `${r.stderr || ""}\n${r.stdout || ""}`.split(/\r?\n/).map((s) => s.trim()).find(Boolean) || `código ${r.status}`;
  return { ok: false, detalle: msg.slice(0, 200) };
}
function report(list) {
  const down = [];
  for (const n of list) {
    const r = check(n);
    const para = entries[`service_${n}`].comment.replace(/^lo necesitan:\s*/i, "");
    console.log(`${r.ok ? "OK" : "NO"}  ${n} (${entries[`service_${n}`].value})${r.ok ? "" : `: ${r.detalle}`}${para ? `  · lo necesitan: ${para}` : ""}`);
    if (!r.ok) down.push(n);
  }
  return down;
}
const yes = (v) => /^(s[ií]|yes|true)$/i.test(String(v || "").trim());

if (opt.start) {
  const n = opt.start;
  if (!services.includes(n)) { console.log(`El perfil no tiene el servicio "${n}".`); process.exit(2); }
  if (check(n).ok) { console.log(`OK  ${n} ya estaba listo.\nSERVICIOS: OK`); process.exit(0); }
  const start = entries[`service_${n}_start`]?.value;
  if (!yes(entries[`service_${n}_agent_start`]?.value) || !start) {
    console.log(`NO  ${n}: el perfil no permite que un agente lo arranque${start ? "" : " (no tiene service_" + n + "_start)"}. Pídeselo al dueño.`);
    process.exit(2);
  }
  if (unsafe(start)) { console.log(`NO  ${n}: el comando de arranque del perfil es compuesto; usa uno solo (o un script del proyecto).`); process.exit(2); }
  const espera = Math.max(10, Number(entries[`service_${n}_wait`]?.value) || 180);
  // Se lanza aparte (no se espera a que termine: arrancar una aplicación puede no volver nunca) y se comprueba hasta que responde.
  const child = spawn(start, { cwd: ROOT, shell: true, detached: true, stdio: "ignore", windowsHide: true });
  child.on("error", (e) => { console.log(`NO  ${n}: no se pudo ejecutar "${start}": ${e.message}`); process.exit(1); });
  child.unref();
  console.log(`Arrancando ${n} con "${start}" (espero hasta ${espera} s)...`);
  const t0 = Date.now();
  while (Date.now() - t0 < espera * 1000) {
    await new Promise((r) => setTimeout(r, 5000));
    if (check(n).ok) { console.log(`OK  ${n} listo en ${Math.round((Date.now() - t0) / 1000)} s.\nSERVICIOS: OK`); process.exit(0); }
  }
  console.log(`NO  ${n}: no responde tras ${espera} s.\nSERVICIOS: NO DISPONIBLES: ${n}`);
  process.exit(1);
}

const list = opt.service ? [opt.service] : services;
if (opt.service && !services.includes(opt.service)) { console.log(`El perfil no tiene el servicio "${opt.service}".`); process.exit(2); }
if (!list.length) { console.log("SERVICIOS: ninguno configurado"); process.exit(0); }
const down = report(list);
console.log(down.length ? `SERVICIOS: NO DISPONIBLES: ${down.join(", ")}` : "SERVICIOS: OK");
process.exit(down.length ? 1 : 0);
