# AI Factory en este repositorio

Este repo trae su propia fábrica de agentes para opencode V2. Todo está en el repo: si lo clonas en otra PC, la fábrica viene con él. Se instaló y se actualiza con el comando `ai-factory-kit` del kit; la versión y las opciones están en `.factory/kit.json`.

## Qué hay y dónde

| Ruta | Qué es | ¿Lo editas? |
|---|---|---|
| `.opencode/agents/` | Agentes: `po`, `orchestrator`, `dev`, `dev-pro`, `reviewer`, `integrator` | No. Son genéricos, iguales en todos los proyectos |
| `.opencode/commands/` | `/story`, `/feature`, `/status`, `/auditar`, `/reparto`, `/versus`, `/audit-agents-perform` | No |
| `.factory/reparto.md` | Señales de complejidad y qué agente toca en cada nivel (lo leen el PO y el orquestador) | Sí |
| `.opencode/skills/ai-factory/` | Proceso y plantillas (encargo, informe, revisión, issue, PR) | No |
| `opencode.jsonc` | Agente por defecto, políticas duras, bloqueos de devs, modelos, memoria (Engram) | Sí: modelos y bloqueos |
| `AGENTS.md` (raíz) | Reglas del producto y la arquitectura de ESTE proyecto | Sí |
| `apps/*/AGENTS.md`, `packages/*/AGENTS.md` | Reglas de cada app o paquete. Se cargan solas cuando un agente toca esa carpeta | Sí |
| `.factory/profile.md` | Ramas, comandos, rutas de riesgo y recursos compartidos de este proyecto | Sí |
| `.factory/bin/main-only.mjs` | Guardia: los scripts pesados fallan dentro de un worktree | No |
| `.factory/bin/clean-task.mjs` | Limpia una tarea cerrada: su worktree, sus archivos de `.factory/state/` y sus filas | No |
| `.factory/bin/metricas.mjs` | Informe de rendimiento de agentes y modelos a partir de los comentarios de métricas en GitHub | No |
| `.factory/bin/agy-dev.mjs` | Puente con Antigravity CLI para `dev-agy`: lanza agy, espera, hace push y crea la PR | No |
| `.factory/agy-permisos.json` | Permisos recomendados para agy (cópialos a tu configuración de agy) | Sí |
| `.factory/DRILL.md` | Simulacro para comprobar que todo funciona | No |
| `.factory/kit.json` | Versión del kit y opciones de instalación | No |
| `.factory/state/` | Sesiones, encargos, informes, revisiones de ESTA máquina | No se sube a git |
| `.engram/config.json` | Nombre del proyecto en la memoria (Engram) | No |

Los agentes no llevan nada del proyecto. Lo del proyecto va en `AGENTS.md`, en los `AGENTS.md` de cada carpeta y en `.factory/profile.md`. Todos los agentes trabajan desde la raíz del repo y pueden tocar cualquier app o paquete.

## Agentes y uso

| Agente | Qué hace |
|---|---|
| `po` | Ideas → issues con criterios de aceptación (`factory:draft`). Tú los apruebas (`factory:ready`) |
| `orchestrator` | Con el que hablas. Prepara ramas, delega, registra sesiones, pide revisiones, abre PRs |
| `dev` / `dev-pro` | Una tarea con TDD. Modo directo (carpeta del proyecto) o paralelo (worktree). Abre su PR cuando el orquestador se lo pide |
| `dev-agy` / `dev-agy-pro` | Devs externos: la tarea la hace Antigravity CLI (agy), cada uno con su modelo. Si lo pides (`/feature --agy …`) o lo asigna `reparto.md`. Su puente hace el push y la PR |
| `reviewer-agy` | Segundo revisor ciego con agy (otra familia de modelos) en las tareas `risk:critical`. Solo lectura: si agy toca algo, la revisión no cuenta |
| `reviewer` | Revisión. Sesión nueva por tarea; la misma en sus re-revisiones |
| `integrator` | Ejecuta las comprobaciones pesadas en la carpeta principal (modo paralelo) y une ramas cuando pides una sola PR |

```text
/story <idea>                          el PO crea issues
/feature 12                            modo directo; al terminar, el dev abre su PR
/feature --paralelo 12 15 18           modo paralelo; una PR por tarea
/feature --una-pr 18 19                todo en una sola PR (rama de entrega)
/feature --sin-pr 20                   solo ramas revisadas, sin PR
/feature --base release/2.1 21         PRs contra otra rama
/status                                estado y lo que espera de ti
/auditar                               revisa el proyecto contra el estándar de la fábrica y te propone ajustes
/reparto                               adapta .factory/reparto.md (complejidad → agente) a este proyecto
/feature --pro 21                      fuerza el agente (--dev, --pro, --agy); sin opción elige con reparto.md
/audit-agents-perform                  qué agente y modelo trabaja mejor según complejidad, tipo y riesgo
/versus dev,dev-pro 21                 la misma tarea a varios agentes, revisión ciega y comparación
/versus dev,dev-agy --sintetica ui     igual, con una tarea inventada por el orquestador (no se entrega)
```

Tú apruebas los issues, haces todos los merges en GitHub y pasas a producción.

## Usar este repo en una PC nueva (Windows)

1. Instala: Git, Node, pnpm, opencode V2, GitHub CLI (`gh`, y después `gh auth login`) y Engram (`engram.exe` desde las Releases de github.com/Gentleman-Programming/engram, en una carpeta que esté en el PATH).
2. Clona el repo y ejecuta `pnpm install` en su carpeta.
3. Copia a mano tus secretos locales (`.dev.vars`, `.env`): no están en git.
4. Recomendado: en `C:\Users\<tu usuario>\.config\opencode\opencode.jsonc` pon `{ "update": "disable" }` para que opencode no se actualice solo (este ajuste solo funciona ahí).
5. Abre una terminal en la carpeta del repo, ejecuta `opencode`, pulsa `Ctrl+X` y luego `A`: deben salir `orchestrator` y `po`. Pregúntale al orquestador "¿qué subagentes puedes lanzar?": debe nombrar `dev`, `dev-pro`, `reviewer` e `integrator`.

`.factory/state/` no está en git (es el estado de trabajo de cada PC). En un clon nuevo no existe: el orquestador lo crea la primera vez que lo abres.

## Reparto y métricas

- **Complejidad:** el PO pone en cada issue `**Complejidad:**` y la etiqueta `complejidad:baja|media|alta`, calculadas con `.factory/reparto.md`. El orquestador lo recalcula al planificar, elige el agente con ese archivo y te dice por qué. Tú siempre puedes forzarlo (`--dev`, `--pro`, `--agy`).
- **Registro:** quien crea cada PR deja un comentario de métricas (agente y modelo exactos, revisor, rondas, hallazgos, duración). Queda en GitHub aunque cambies los modelos de los agentes.
- **`/audit-agents-perform`** cuenta esos comentarios y lo que sale de GitHub (CI, merge, reverts, bugs posteriores) y propone cambios para `reparto.md`. **`/versus`** compara agentes en la misma tarea. Los dos cargan la skill `factory-versus`, que no se usa en el flujo normal.

## Qué se guarda en local y cuándo se borra

`.factory/state/` solo tiene lo de las tareas vivas: el encargo, los informes, las revisiones y el cuerpo de la PR de cada una, y una fila por sesión en `sesiones.md`. Cuando la PR de una tarea está mergeada, el orquestador lo comprueba (al arrancar y en `/status`), guarda en Engram lo que sirva para el futuro y ejecuta `node .factory/bin/clean-task.mjs <tarea>`, que borra todo lo de esa tarea y su worktree. Lo que queda para siempre está en GitHub (issue y PR) y en Engram.

Los worktrees (solo en modo paralelo) se crean fuera del proyecto, en `dir_worktrees` del perfil. Cada uno es una copia completa del proyecto con su propio `node_modules`, porque el dev necesita pasar tests ahí; desaparece cuando se limpia la tarea. La primera vez, opencode puede pedirte permiso para escribir fuera del proyecto: apruébalo.

Desde la carpeta del proyecto:
- Ver lo que sobra: `node .factory/bin/clean-task.mjs --list`
- Borrarlo (archivos sin tarea viva y carpetas de `.factory/state/worktrees` que ya no son worktrees): `node .factory/bin/clean-task.mjs --orphans`

En Windows, si un worktree no se puede borrar porque hay archivos en uso, cierra lo que use esa carpeta (editor, terminal, servidor de desarrollo, tests) y vuelve a ejecutarlo.

## Agentes con agy (Antigravity CLI)

`dev-agy` no programa: es un puente. Lanza `agy` sin interfaz con el encargo en la carpeta de la tarea, espera, devuelve su informe y, cuando el orquestador lo pide, hace push y crea la PR con `.factory/bin/agy-dev.mjs` (que se niega con ramas protegidas, PRs contra producción o cambios sin commitear). Las correcciones siguen la misma conversación de agy.

Antes de usarlo, en cada PC:
1. Instala agy y abre `agy` una vez en una terminal para iniciar sesión (sin eso, el modo sin interfaz falla).
2. **Configuración de agy:** el instalador (install y `--update`) añade a tu configuración global de agy (`~/.gemini/antigravity-cli/settings.json`; en Windows `C:\Users\<tu usuario>\.gemini\antigravity-cli\settings.json`) la confianza en la carpeta del proyecto y en la de sus worktrees (`trustedWorkspaces`) y las reglas deny/allow de `.factory/agy-permisos.json`. Solo añade, nunca quita lo tuyo, y deja una copia en `settings.json.ai-factory.bak`. Con `--sin-config-agy` no lo toca. Va ahí porque agy solo lee permisos y confianza de su configuración global: un repositorio no puede declararse de confianza a sí mismo. Las reglas de GitHub sobre `main` y `develop` siguen siendo la barrera final.
3. El modelo de cada agente con agy está en su archivo (`Tu modelo de agy:`); se cambia con `ai-factory-kit <ruta> --update --agy-model … --agy-pro-model … --agy-reviewer-model …`. El tiempo máximo de cada ronda, en `.factory/profile.md` (`agy_timeout`). Lista de modelos: `agy models`.

Funciona igual en Windows, Linux y macOS, sin configurar nada distinto: el script detecta el sistema. En Windows lanza agy con PowerShell en una consola oculta (para que sus comandos no abran ventanas); en Linux y macOS, como proceso independiente. En todos basta con que `agy` funcione en una terminal. La configuración de permisos de agy está en `~/.gemini/antigravity-cli/settings.json` (en Windows, `C:\Users\<tu usuario>\.gemini\antigravity-cli\settings.json`).

Uso: `/feature --agy 21`, o pídeselo al orquestador ("que lo haga agy").

## Llevar la memoria a otra PC (opcional)

En la terminal, dentro de la carpeta del repo:
- En la PC de origen: `engram sync` crea archivos en `.engram/chunks/`. Revísalos (que no haya secretos) y súbelos a git.
- En la PC nueva, después de traer esos archivos: `engram sync --import`.

## Actualizar la fábrica

Con el comando del kit (`ai-factory-kit`; si no lo tienes, en la carpeta del kit `pnpm link --global` una vez), desde cualquier carpeta:

```bash
ai-factory-kit <ruta-de-este-proyecto> --update
```

Reemplaza solo lo que es del kit: agentes, comandos, skill, `.factory/README.md`, `.factory/DRILL.md`, la guardia y el bloque de la fábrica en `AGENTS.md`. Usa las mismas opciones de la instalación (están en `.factory/kit.json`). Para cambiar el modelo de los agentes: `--update --model proveedor/modelo`.

No toca `opencode.jsonc`, `.factory/profile.md`, `.factory/state/` ni tus reglas de `AGENTS.md`.

## Llevar la fábrica a otro proyecto

```bash
ai-factory-kit <ruta-del-otro-proyecto> --stack cloudflare --model proveedor/modelo --move-legacy
```

Quita `--stack cloudflare` si ese proyecto no usa Cloudflare. Los detalles están en el README del kit.
