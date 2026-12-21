---
description: AI Factory - revisa el proyecto contra el estándar de la fábrica (scripts, AGENTS.md, opencode.jsonc, perfil, servicios locales, repo, agy) y te propone los ajustes; no cambia nada sin tu OK
agent: orchestrator
---
Audita este proyecto contra el estándar de la AI Factory y propónme cómo ajustarlo. No cambies nada todavía.

1. Carga la skill `ai-factory` y lee `references/estandar-proyecto.md` entera: es la lista de comprobación.
2. Reúne lo necesario con `explore` (varios a la vez, uno por bloque, pidiendo rutas y extractos cortos, no archivos enteros):
   - Scripts del `package.json` de la raíz y, si es monorepo, el script `test` de cada app/paquete. Qué comandos ejecuta el CI (`.github/workflows/`) y si alguno corre sin `.git`.
   - Todos los `AGENTS.md` (raíz y carpetas): reglas que chocan con la fábrica, contenido que se queda viejo, duplicados, y lo que en la raíz es propio de una sola app o paquete.
   - `opencode.json`/`opencode.jsonc`: políticas, MCP (memoria) y si conviven los dos.
   - `.factory/profile.md`: `TODO`/`VERIFICAR` pendientes y comandos que no existen.
   - Servicios locales (sección 7 del estándar): qué servicios de la máquina necesitan los tests o comandos (Docker, bases de datos, emuladores…), con qué comando se comprueba cada uno y qué lo necesita. Si la sección "Servicios locales" del perfil falta o está incompleta, propón las líneas exactas. Si ya tiene servicios, ejecuta tú `node .factory/bin/services.mjs` (una llamada) para comprobar que los comandos funcionan. Pregúntame si quiero que alguno lo pueda arrancar el orquestador (`_start` y `_agent_start`).
   - Repo: `.gitignore`, si `.factory/state` está versionado (`git ls-files .factory/state`), agentes que no son de la fábrica y plantillas de `.github/`.
   - Agentes con agy (solo si existe `.factory/bin/agy-dev.mjs`): ejecuta tú `node .factory/bin/agy-dev.mjs permisos`, solo, en una llamada. Comprueba la configuración global de agy contra este proyecto (confianza, escritura, los comandos del perfil y que nada prohibido esté permitido). Cada `FALTA` o `PELIGRO` es un hallazgo bloqueante, con su `Arreglo:` como propuesta. Cruza sus comandos con los scripts del `package.json`: si un script no usa el nombre del contrato, la propuesta es el alias del contrato (así agy lo tiene permitido con `--update`), no una regla suelta.
   Tú lee solo lo puntual (el perfil, un `package.json` corto) con `read`. En la terminal, un comando por llamada (p. ej. `git ls-files .factory/state` solo, sin `;`, `echo`, `ls` ni `cat`).
3. Guarda el informe completo en `.factory/state/auditoria.md` y muéstrame un resumen con este formato:

   ```
   ## Auditoría de <proyecto>
   ### Bloqueante (la fábrica funciona mal sin esto)
   | # | Dónde | Qué hay | Propuesta concreta (texto o línea exacta) |
   ### Recomendado
   | # | Dónde | Qué hay | Propuesta concreta |
   ### Opcional
   | # | Dónde | Qué hay | Propuesta concreta |
   ### Preguntas
   1. <lo que no se ve desde el repo o depende de ti, con opciones y tu recomendación>
   ```
   - Cada hallazgo con su archivo y línea, y la propuesta lista para copiar (la línea nueva, el script, la política). Nada genérico.
   - Si algo del proyecto ya cumple, no lo listes.
   - Respeta el idioma de cada archivo del proyecto (si su AGENTS.md está en inglés, propón el texto en inglés).
4. Termina con: "¿Cuáles aplico? (números, `todos` o `ninguno`)".

Cuando te diga cuáles: lanza un `dev` en modo directo con un encargo `chore` (rama `chore/factory-ajustes`) que aplique SOLO esos puntos, con el texto exacto del informe; pasa por revisión y entrega como cualquier tarea. Los cambios de permisos o políticas, solo los que yo haya elegido. Lo que es mío (rulesets de GitHub, quitar plantillas, decisiones de alcance, la configuración global de agy, que está fuera del repo) no lo hace nadie: te lo dejo anotado como pendiente mío, con el comando o la línea exacta (p. ej. `ai-factory-kit <ruta> --update` después de crear los alias de los scripts).

$ARGUMENTS
