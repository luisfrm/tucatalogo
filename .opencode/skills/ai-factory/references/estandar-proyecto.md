# Estándar de proyecto para la AI Factory

Lo que la fábrica espera de un proyecto para trabajar bien. Lo usa `/auditar`: comparar el proyecto con esto y proponer ajustes al dueño. Nada de aquí se aplica sin su OK.

## 1. Contrato de scripts (`package.json` de la raíz)

| Script | Qué hace | Quién lo usa | Guardia |
|---|---|---|---|
| tests de una app o paquete (`pnpm --filter <paquete> test` en monorepo) | Tests dirigidos | dev, mientras trabaja | no |
| `test` | Suite completa | CI | no |
| `test:all` | La suite completa para los agentes | dev en directo, integrador | sí |
| `test:e2e` | E2E | dev en directo, integrador, CI | sí |
| `db:generate` | Genera la migración sin aplicarla | dev en una tarea de esquema | no |
| `db:migrate:local` | Aplica las migraciones a la base de datos LOCAL (o de desarrollo, nunca producción) | dev en directo, integrador | sí |
| `db:migrate` | Aplica las migraciones a la base de datos compartida | solo CI o el dueño | bloqueado para agentes |
| `db:push`, `db:seed*` | Prototipo y datos | el dueño, con aprobación | bloqueado para agentes |
| `dev` | Servidores de desarrollo | el dueño | bloqueado para agentes |

- **Guardia** = el script empieza por `node .factory/bin/main-only.mjs && `. Falla en un worktree; en una copia normal del repo (también en el CI) pasa.
- Si el proyecto ya usa otros nombres, proponer alias con los del contrato antes que renombrar: renombrar puede romper el CI o la costumbre del equipo.
- Antes de proponer la guardia en un script, mirar si el CI lo ejecuta (`.github/workflows/`) en un contexto sin `.git` (por ejemplo, dentro de una imagen de Docker): ahí fallaría.
- Si el proyecto no tiene base de datos, las filas `db:*` no aplican.
- **Con agy, los nombres importan:** agy solo ejecuta lo que su configuración global permite, comparando palabra a palabra (`pnpm test` no cubre `pnpm test:all`). El instalador permite los scripts del contrato con su nombre exacto; un script con otro nombre queda denegado. Otra razón para el alias.

## 2. `opencode.jsonc` del proyecto

- **Políticas del contrato** (si hay base de datos):
  ```jsonc
  { "action": "tool.use", "resource": "shell:*db:migrate", "effect": "deny" },
  { "action": "tool.use", "resource": "shell:*db:migrate *", "effect": "deny" },
  { "action": "tool.use", "resource": "shell:*db:push*", "effect": "deny" },
  { "action": "tool.use", "resource": "shell:*db:seed*", "effect": "deny" },
  ```
  (`*db:migrate` exacto deja pasar `db:migrate:local`.)
- **Reglas "nunca" del AGENTS.md que se pueden comprobar con un comando** (p. ej. "never use wrangler manually", "nunca terraform apply"): proponer también una política. El AGENTS.md es una instrucción; la política es la barrera.
- **MCP de memoria:** el Engram de la fábrica (`engram mcp --tools=agent`). Otros servidores de memoria con herramientas distintas confunden a los agentes: proponer quitarlos.
- Un solo archivo de configuración: si conviven `opencode.json` y `opencode.jsonc`, proponer juntarlos.

## 3. AGENTS.md

- **Raíz = índice + invariantes que valen para todo el repo.** Comandos, estructura, reglas transversales en una línea, dónde leer más. Lo propio de una app o paquete va en el `AGENTS.md` de su carpeta (opencode lo carga cuando un agente lee un archivo de esa carpeta).
- **Choques con la fábrica** (proponer reescribir o quitar):
  - "No hagas commit / nunca commitees": en la fábrica el dev commitea en la rama de su tarea y abre la PR cuando el orquestador se lo dice. Lo que sí sigue valiendo: nunca en ramas protegidas, nunca merge.
  - "Ejecuta la suite completa antes de…": en la fábrica, tests dirigidos durante el trabajo y la suite con `test:all` en la verificación.
  - "Actualiza la documentación al terminar cada turno": en la fábrica, quien implementa actualiza la doc que su cambio exige, en el mismo commit.
  - Instrucciones de otro sistema de memoria, de agentes que ya no existen, de carpetas de traspaso entre agentes (`docs/issues/<n>/`, `handoff.md`…) o de formatos de PR/issue distintos de las plantillas de la fábrica.
  - Listas que ya da la herramienta (skills disponibles) o lecturas obligatorias largas ("lee primero estos 15 archivos"): eso lo hace `explore` cuando hace falta.
- **Contenido que se queda viejo** dentro de reglas (números de issue pendientes, "por ahora", fechas): proponer moverlo a la documentación o a los issues.
- **Duplicados:** la misma regla en varios AGENTS.md o en AGENTS.md y en la doc.

## 4. `.factory/profile.md`

- Sin `TODO` ni `VERIFICAR` pendientes.
- Cada comando del perfil existe en `package.json` (o se marca `no existe`).
- Con agy: cada comando del perfil está permitido para agy (lo comprueba `node .factory/bin/agy-dev.mjs permisos`).
- Servicios locales: si algún test o comando necesita un servicio de la máquina, la sección "Servicios locales" lo declara (ver sección 7).
- Rutas de riesgo, recursos compartidos (puertos fijos, bases de datos de test, carpetas de migraciones, contratos) y documentación que mantiene quien implementa: rellenos con lo que hay en el repo.

## 5. Repositorio

- `.gitignore`: `.factory/state/` y `.engram/engram.db`.
- `.factory/state/` no está versionado (si `git ls-files .factory/state` devuelve algo, proponer `git rm -r --cached .factory/state`).
- Agentes en `.opencode/agents/` que no son de la fábrica: proponer quitarlos o moverlos a `.opencode/_legacy-agents/`.
- Ramas protegidas en GitHub (rulesets sobre `main`/`develop`: sin borrado, sin force push, PR obligatoria): no se ve desde el repo; preguntar al dueño si están.
- Plantillas de `.github/` (PR, issues) distintas de las de la fábrica: preguntar si se quitan o se dejan para personas.

## 6. Agentes con agy (si `.factory/bin/agy-dev.mjs` existe)

agy no obedece los permisos de opencode: solo lee su configuración global (`~/.gemini/antigravity-cli/settings.json`; en Windows `C:\Users\<usuario>\.gemini\antigravity-cli\settings.json`). En modo sin interfaz deniega todo lo que no esté permitido. `node .factory/bin/agy-dev.mjs permisos` compara esa configuración con el proyecto:

- `trustedWorkspaces` incluye la carpeta del proyecto y `<nombre>.worktrees`. Sin esto, en un worktree agy no puede ni leer el encargo.
- `permissions.allow` tiene `write_file(...)` para las dos carpetas.
- Cada comando del perfil (`instalar`, `lint`, `typecheck`, `tests_dirigidos`, `suite_completa`, `e2e`, `migraciones_aplicar_local`) y `db:generate` está permitido.
- Nada en `allow` deja pasar lo prohibido: `db:migrate`, `db:push`, `db:seed*`, `dev`, `git push`, `gh pr create`, despliegues, `printenv`. Una regla amplia como `command(pnpm)` lo permite todo: es `PELIGRO`.

Arreglos:
- Lo que falta del contrato y de las carpetas: `ai-factory-kit <ruta> --update` (solo añade, con copia de seguridad).
- Un script con otro nombre: alias con el del contrato y `--update`. Una regla a mano solo si el dueño no quiere el alias.
- La configuración es global y está fuera del repo: es tarea del dueño, nunca de un agente. Cada PC tiene la suya: en otra PC, repetir `--update`.

## 7. Servicios locales (sección "Servicios locales" del perfil)

Servicios de la máquina que necesitan algunos tests o comandos: Docker o Podman, una base de datos instalada, Redis, emuladores (Firebase, Supabase, LocalStack…). Los arranca el dueño; el orquestador los comprueba con `node .factory/bin/services.mjs` antes de lanzar, verificar y entregar, y si no responden lo que los necesita no se ejecuta y queda en "No probado" de la PR.

Dónde mirar: scripts del `package.json` (raíz y apps) que usan `docker`, `docker compose`, `podman`, `testcontainers`, `supabase start`, emuladores o `redis-server`; archivos `docker-compose*.yml` / `compose*.yml`; la configuración de los tests (setup global que conecta con una base de datos); el AGENTS.md y la documentación ("arranca Docker antes de…"); Engram (`mem_search "docker"`, "servicio").

Por cada servicio, propuesta lista para copiar:
- `- service_<nombre>: <comando que sale con 0 si está listo>   # lo necesitan: <comandos o tests>`. Ejemplos: `docker info`, `pg_isready -h localhost`, `redis-cli ping`. Un solo comando; si hace falta más, un script del proyecto.
- Arranque (pregunta al dueño; por defecto no): `service_<nombre>_start` con un comando o script del proyecto que lo arranque (puede tener que distinguir Windows, macOS y Linux: mejor un script de Node del proyecto) y `service_<nombre>_agent_start: yes | no`. Con `sí`, el orquestador lo arranca sin preguntar cuando haga falta: solo para servicios que no molesta arrancar.
- Los scripts que levantan contenedores o datos de test sobre un servicio ya arrancado (`test:db:up`) no son servicios: van en el perfil como comandos que el dev puede ejecutar, y en "Recursos compartidos" si usan un puerto o contenedor fijo (en modo paralelo, los ejecuta el integrador).
- Si el AGENTS.md o la documentación dicen a los agentes que arranquen el servicio ("arranca Docker si hace falta"), proponer cambiarlo: lo arranca el dueño.
