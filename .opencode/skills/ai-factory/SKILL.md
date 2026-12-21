---
name: ai-factory
description: Protocolo de la AI Factory (PO, orquestador, devs en directo o en worktrees, revisor ciego, integrador, entrega por PR, GitHub Issues, Engram). Cárgala siempre que seas orchestrator, dev, dev-pro, reviewer o integrator, o cuando trabajes con .factory/.
---
# AI Factory

Una fábrica de desarrollo con agentes de opencode V2 sobre un repositorio git:

- `po` (primario o subagente): convierte ideas y PLAN.md en issues (requerimiento, bug, seguimiento, épica) con la plantilla del proyecto. No escribe código.
- `orchestrator` (primario): habla con el dueño, convierte issues en tareas, prepara ramas, delega, registra sesiones, abre PRs.
- `dev` / `dev-pro` (subagentes): una tarea = una rama. Modo directo en la carpeta principal (por defecto) o paralelo en su worktree. TDD. Push de su rama y su PR cuando el orquestador lo pida.
- `dev-agy` y `dev-agy-pro` (subagentes puente): la tarea la hace Antigravity CLI (agy) a través de `.factory/bin/agy-dev.mjs`, con el modelo de cada uno. agy sigue `references/agy-reglas.md`.
- `reviewer-agy` (subagente puente): segundo revisor ciego con agy, de otra familia de modelos; agy sigue `references/agy-revision.md` en solo lectura.
- `reviewer` (subagente): revisión ciega; sesión nueva por tarea y la misma sesión para sus re-revisiones. No edita.
- `integrator` (subagente): en la carpeta principal verifica ramas (migraciones locales, suite, e2e) o las une en una rama de entrega cuando el dueño quiere una sola PR.
- Entrega por defecto: una PR por tarea, creada por su dev cuando el orquestador se lo pide. El dueño puede pedir una sola PR, otra rama destino o ninguna PR.
- El dueño (humano): decide producto, hace TODOS los merges en GitHub, despliega a producción.

## Quién ejecuta qué

Cada cosa tiene un dueño. Si te toca algo que no está en tu columna, no lo intentes ni busques otra vía: dilo en tu informe y el orquestador se lo pide a quien toca.

| | dev / dev-pro | integrator | reviewer (y reviewer-agy) | orchestrator | dev-agy (y dev-agy-pro) | po |
|---|---|---|---|---|---|---|
| Instalar dependencias, lint, typecheck, tests dirigidos | sí | sí | sí | no | no (lo hace agy) | no |
| Suite completa, migraciones locales, e2e (scripts del perfil con guardia) | solo en modo directo | sí (verificar y unir) | no | no | no (lo hace agy; si no, el integrador) | no |
| Editar código y commitear | su tarea | no | no | no | no (lo hace agy) | no |
| Push y PR | su rama y su PR, cuando se le pide | solo la rama de entrega (unir) | no | PR de `una-pr` | con su script | no |
| Issues y etiquetas | leer | no | leer | sí | leer | sí |
| Comprobar servicios locales (`services.mjs`) | si falla un comando | sí, antes de verificar | no | sí, antes de lanzar, verificar y entregar | no | no |
| Arrancar servicios de la máquina (Docker Desktop, motores…) | nunca | nunca | nunca | solo `services.mjs --start`, si el perfil lo permite | nunca | nunca |
| Servidores de desarrollo, despliegues, `--remote`, migraciones contra bases compartidas, merges | nunca | nunca | nunca | nunca | nunca | nunca |

## Qué leer según tu rol

| Rol | Lee |
|---|---|
| po | `references/plantilla-issue.md`, `references/tracker-github.md` |
| orchestrator | `references/orquestacion.md` (entera), `references/plantilla-pr.md`, `references/tracker-github.md`, `references/registro.md`; en `/auditar`, `references/estandar-proyecto.md`; al pedir la PR, `references/metricas.md` |
| dev, dev-pro | `references/plantilla-informe.md`, `references/plantilla-pr.md` |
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
- `.factory/bin/clean-task.mjs` (versionado): limpia una tarea cerrada (worktree, archivos y filas).
- `.factory/state/` (ignorado por git, solo en el checkout principal; lo escribe el orquestador, y `stories/` el PO). Es temporal: solo lo de las tareas vivas.
  - `sesiones.md`: una fila por sesión de las tareas vivas.
  - `backlog.md`: cola priorizada.
  - `dispatch/<tarea>.md`, `reports/<tarea>-<ronda>.md`, `reviews/<tarea>-<ronda>.md`, `pr-<tarea>.md`, `stories/<slug>.md` (borradores del PO).
  - `<tarea>` = número del issue, o un slug que empieza por letra si no hay issue.
