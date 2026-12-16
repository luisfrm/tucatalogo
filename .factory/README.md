# AI Factory en este repositorio

Este repo trae su propia fábrica de agentes para opencode V2. Todo está en el repo: si lo clonas en otra PC, la fábrica viene con él. Se instaló y se actualiza con `install.mjs` del kit `ai-factory-kit`; la versión y las opciones están en `.factory/kit.json`.

## Qué hay y dónde

| Ruta | Qué es | ¿Lo editas? |
|---|---|---|
| `.opencode/agents/` | Agentes: `po`, `orchestrator`, `dev`, `dev-pro`, `reviewer`, `integrator` | No. Son genéricos, iguales en todos los proyectos |
| `.opencode/commands/` | `/story`, `/feature`, `/status` | No |
| `.opencode/skills/ai-factory/` | Proceso y plantillas (encargo, informe, revisión, issue, PR) | No |
| `opencode.jsonc` | Agente por defecto, políticas duras, bloqueos de devs, modelos, memoria (Engram) | Sí: modelos y bloqueos |
| `AGENTS.md` (raíz) | Reglas del producto y la arquitectura de ESTE proyecto | Sí |
| `apps/*/AGENTS.md`, `packages/*/AGENTS.md` | Reglas de cada app o paquete. Se cargan solas cuando un agente toca esa carpeta | Sí |
| `.factory/profile.md` | Ramas, comandos, rutas de riesgo y recursos compartidos de este proyecto | Sí |
| `.factory/bin/main-only.mjs` | Guardia: los scripts pesados fallan dentro de un worktree | No |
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
```

Tú apruebas los issues, haces todos los merges en GitHub y pasas a producción.

## Usar este repo en una PC nueva (Windows)

1. Instala: Git, Node, pnpm, opencode V2, GitHub CLI (`gh`, y después `gh auth login`) y Engram (`engram.exe` desde las Releases de github.com/Gentleman-Programming/engram, en una carpeta que esté en el PATH).
2. Clona el repo y ejecuta `pnpm install` en su carpeta.
3. Copia a mano tus secretos locales (`.dev.vars`, `.env`): no están en git.
4. Recomendado: en `C:\Users\<tu usuario>\.config\opencode\opencode.jsonc` pon `{ "update": "disable" }` para que opencode no se actualice solo (este ajuste solo funciona ahí).
5. Abre una terminal en la carpeta del repo, ejecuta `opencode`, pulsa `Ctrl+X` y luego `A`: deben salir `orchestrator` y `po`. Pregúntale al orquestador "¿qué subagentes puedes lanzar?": debe nombrar `dev`, `dev-pro`, `reviewer` e `integrator`.

`.factory/state/` empieza vacío en cada PC.

## Llevar la memoria a otra PC (opcional)

En la terminal, dentro de la carpeta del repo:
- En la PC de origen: `engram sync` crea archivos en `.engram/chunks/`. Revísalos (que no haya secretos) y súbelos a git.
- En la PC nueva, después de traer esos archivos: `engram sync --import`.

## Actualizar la fábrica

Con el kit (`ai-factory-kit`), desde cualquier carpeta:

```bash
node <ruta-del-kit>/install.mjs <ruta-de-este-proyecto> --update
```

Reemplaza solo lo que es del kit: agentes, comandos, skill, `.factory/README.md`, `.factory/DRILL.md`, la guardia y el bloque de la fábrica en `AGENTS.md`. Usa las mismas opciones de la instalación (están en `.factory/kit.json`). Para cambiar el modelo de los agentes: `--update --model proveedor/modelo`.

No toca `opencode.jsonc`, `.factory/profile.md`, `.factory/state/` ni tus reglas de `AGENTS.md`.

## Llevar la fábrica a otro proyecto

```bash
node <ruta-del-kit>/install.mjs <ruta-del-otro-proyecto> --stack cloudflare --model proveedor/modelo --move-legacy
```

Quita `--stack cloudflare` si ese proyecto no usa Cloudflare. Los detalles están en el README del kit.
