---
name: ai-factory
description: Protocolo de la AI Factory (orquestador, devs en paralelo en worktrees, revisor ciego, integrador, GitHub Issues/PRs, Engram). Cárgala siempre que seas orchestrator, dev, dev-pro, reviewer o integrator, o cuando trabajes con .factory/.
---
# AI Factory

Una fábrica de desarrollo con agentes de opencode V2 sobre un repositorio git:

- `po` (primario o subagente): convierte ideas y PLAN.md en issues con criterios BDD. No escribe código.
- `orchestrator` (primario): habla con el dueño, convierte issues en tareas, prepara ramas, delega, registra sesiones, abre PRs.
- `dev` / `dev-pro` (subagentes): una tarea = una rama. Modo directo en el checkout principal (por defecto) o modo paralelo en su worktree (si el dueño lo pide). TDD. Push de su rama.
- `reviewer` (subagente): revisión ciega; sesión nueva por tarea y la misma sesión para sus re-revisiones. No edita.
- `integrator` (subagente, solo modo paralelo): en el checkout principal, merge `--no-ff` a `integration/<fecha>`, migraciones locales, suite completa, e2e.
- El dueño (humano): decide producto, hace TODOS los merges en GitHub, despliega a producción.

## Qué leer según tu rol

| Rol | Lee |
|---|---|
| po | `references/plantilla-historia.md`, `references/tracker-github.md` |
| orchestrator | `references/orquestacion.md` (entera), `references/tracker-github.md`, `references/registro.md` |
| dev, dev-pro | `references/plantilla-informe.md` |
| reviewer | `references/plantilla-revision.md` |
| integrator | `references/plantilla-informe.md` |
| todos | `references/reglas-duras.md`, `references/memoria-engram.md` |

Plantilla de encargo (la escribe el orquestador): `references/plantilla-encargo.md`.

## Dónde está cada cosa

- Los agentes, comandos y esta skill (`.opencode/`) son genéricos: no contienen nada del proyecto.
- Reglas del producto y la arquitectura: `AGENTS.md` raíz y `AGENTS.md` de cada carpeta, más `PLAN.md` si existe.

## Archivos de la fábrica

- `.factory/profile.md` (versionado): comandos, ramas, rutas de riesgo, recursos compartidos. Es la única fuente de comandos del proyecto.
- `.factory/bin/main-only.mjs` (versionado): guardia que hace fallar los scripts pesados dentro de un worktree.
- `.factory/state/` (ignorado por git, solo en el checkout principal; lo escribe el orquestador, y `stories/` el PO):
  - `sesiones.md`: registro de sesiones de subagentes.
  - `backlog.md`: cola priorizada.
  - `dispatch/<issue>.md`, `reports/<issue>-<n>.md`, `reviews/<issue>-<n>.md`, `stories/` (borradores del PO).
  - `decisions.jsonl`: una línea JSON por decisión.
