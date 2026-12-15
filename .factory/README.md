# AI Factory en este repositorio

Este repo trae su propia fábrica de agentes para opencode V2. Todo está en el repo: si lo clonas en otra PC, la fábrica viene con él. No hay scripts de instalación: son archivos que se copian.

## Qué hay y dónde

| Ruta | Qué es | ¿Lo editas? |
|---|---|---|
| `.opencode/agents/` | Agentes: `po`, `orchestrator`, `dev`, `dev-pro`, `reviewer`, `integrator` | No. Son genéricos, iguales en todos los proyectos |
| `.opencode/commands/` | `/story`, `/feature`, `/status`, `/integrate` | No |
| `.opencode/skills/ai-factory/` | Proceso y plantillas (encargo, informe, revisión, historia) | No |
| `opencode.jsonc` | Agente por defecto, políticas duras, bloqueos de devs, modelos, memoria (Engram) | Sí: modelos y bloqueos |
| `AGENTS.md` (raíz) | Reglas del producto y la arquitectura de ESTE proyecto | Sí |
| `apps/*/AGENTS.md`, `packages/*/AGENTS.md` | Reglas de cada app o paquete. Se cargan solas cuando un agente toca esa carpeta | Sí |
| `.factory/profile.md` | Ramas, comandos, rutas de riesgo y recursos compartidos de este proyecto | Sí |
| `.factory/bin/main-only.mjs` | Guardia: los scripts pesados fallan dentro de un worktree | No |
| `.factory/DRILL.md` | Simulacro para comprobar que todo funciona | No |
| `.factory/VERSION` | Versión de la fábrica | No |
| `.factory/state/` | Sesiones, encargos, informes, revisiones de ESTA máquina | No se sube a git |
| `.engram/config.json` | Nombre del proyecto en la memoria (Engram) | No |

Los agentes no llevan nada del proyecto. Lo del proyecto va en `AGENTS.md`, en los `AGENTS.md` de cada carpeta y en `.factory/profile.md`. Todos los agentes trabajan desde la raíz del repo y pueden tocar cualquier app o paquete.

## Agentes y uso

| Agente | Qué hace |
|---|---|
| `po` | Ideas → issues con criterios de aceptación (`factory:draft`). Tú los apruebas (`factory:ready`) |
| `orchestrator` | Con el que hablas. Prepara ramas, delega, registra sesiones, pide revisiones, abre PRs |
| `dev` / `dev-pro` | Una tarea con TDD. Modo directo (carpeta del proyecto) o paralelo (worktree) |
| `reviewer` | Revisión. Sesión nueva por tarea; la misma en sus re-revisiones |
| `integrator` | Solo modo paralelo: une las ramas y prueba el conjunto |

```text
/story <idea>                 el PO crea issues
/feature 12                   modo directo (por defecto)
/feature --paralelo 12 15 18  modo paralelo
/status                       estado y lo que espera de ti
/integrate                    (paralelo) integrar y abrir PR
```

Tú apruebas historias, haces todos los merges en GitHub y pasas a producción.

## Usar este repo en una PC nueva (Windows)

1. Instala: Git, Node, pnpm, opencode V2, GitHub CLI (`gh`, y después `gh auth login`) y Engram (`engram.exe` desde las Releases de github.com/Gentleman-Programming/engram, en una carpeta que esté en el PATH).
2. Clona el repo y ejecuta `pnpm install` en su carpeta.
3. Copia a mano tus secretos locales (`.dev.vars`, `.env`): no están en git.
4. Recomendado: en `C:\Users\<tu usuario>\.config\opencode\opencode.jsonc` pon `{ "update": "disable" }` para que opencode no se actualice solo (este ajuste solo funciona ahí).
5. Abre una terminal en la carpeta del repo, ejecuta `opencode`, pulsa `Ctrl+X` y luego `A`: deben aparecer los seis agentes.

`.factory/state/` empieza vacío en cada PC.

## Llevar la memoria a otra PC (opcional)

En la terminal, dentro de la carpeta del repo:
- En la PC de origen: `engram sync` crea archivos en `.engram/chunks/`. Revísalos (que no haya secretos) y súbelos a git.
- En la PC nueva, después de traer esos archivos: `engram sync --import`.

## Actualizar la fábrica

Cuando tengas una versión nueva del paquete de la fábrica, copia y reemplaza en este repo SOLO:
- `.opencode/agents/`, `.opencode/commands/`, `.opencode/skills/ai-factory/`
- `.factory/bin/`, `.factory/README.md`, `.factory/DRILL.md`, `.factory/VERSION`

No reemplaces `opencode.jsonc`, `AGENTS.md` ni `.factory/profile.md`: son tuyos. Si la versión nueva cambia algo de `opencode.jsonc`, sus notas te dirán qué añadir.

## Llevar la fábrica a otro proyecto

Este repo ya contiene todo. Copia desde aquí a la raíz del otro proyecto:

| Copia | Después, en el otro proyecto |
|---|---|
| `.opencode/agents/`, `.opencode/commands/`, `.opencode/skills/ai-factory/` | Nada |
| `.factory/bin/`, `.factory/README.md`, `.factory/DRILL.md`, `.factory/VERSION` | Nada |
| `.factory/profile.md` | Rellénalo con los datos del otro proyecto |
| `opencode.jsonc` | Cambia `worktree.directory` al nombre del otro proyecto. Quita el bloque de Cloudflare si no aplica |
| `.engram/config.json` | Cambia `project_name` |
| El bloque `<!-- ai-factory:start -->` … `<!-- ai-factory:end -->` de `AGENTS.md` | Pégalo al final del `AGENTS.md` del otro proyecto |

Y en el otro proyecto, igual que aquí: las dos líneas de `.gitignore`, la guardia en los scripts pesados de `package.json` y el simulacro (`.factory/DRILL.md`).
