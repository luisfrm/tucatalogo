# Registro de sesiones (`.factory/state/sesiones.md`)

Solo lo escribe el orquestador. Solo tiene las **tareas vivas**: una fila por sesión de subagente, que se **actualiza** (ronda, estado, fecha). No se añaden filas por ronda. Cuando la tarea se cierra, `clean-task.mjs` quita sus filas.

```markdown
| tarea | agente | sessionID | rama | worktree | ronda | estado | actualizado |
|---|---|---|---|---|---|---|---|
| 12 | dev · opencode-go/deepseek-v4.1-flash#high | ses_xxx | feat/12-logo | C:\…\proyecto.worktrees\12-logo | 3 | pr-abierta (#34) | 2026-12-15 12:20 |
| 12 | reviewer · <modelo> | ses_yyy | feat/12-logo | C:\…\proyecto.worktrees\12-logo | 2 | terminada (APTO) | 2026-12-15 11:40 |
| 20 | dev-pro · <modelo> | ses_aaa | feat/20-precios | principal | 1 | en curso | 2026-12-15 11:10 |
| fix-login | dev · <modelo> | ses_bbb | fix/fix-login | principal | 1 | esperando dueño | 2026-12-15 11:30 |
```

- `tarea`: número del issue, o un slug que empieza por letra si no hay issue.
- `agente`: `<agente> · <modelo exacto>`, anotado al lanzarlo (ver `references/metricas.md`): si después cambias el modelo del agente, las métricas siguen siendo correctas.
- `worktree`: ruta absoluta del worktree (modo paralelo) o `principal` (modo directo).
- Estados: `en curso`, `pendiente`, `en espera`, `esperando dueño`, `bloqueada`, `terminada (<resultado>)`, `pr-abierta (#n)`, `entregada (sin PR)`.

Reglas:
- Ronda nueva del MISMO dev o del MISMO revisor en la MISMA tarea: mismo `sessionID`, actualiza `ronda`, `estado` y `actualizado` en su fila.
- Primera revisión de una tarea: `sessionID` nuevo y fila nueva. Re-revisiones: la misma fila.
- Tarea nueva: siempre `sessionID` nuevo (dev y revisor).

## Archivos de cada tarea

| Archivo | Lo escribe | Se borra |
|---|---|---|
| `dispatch/<tarea>.md` | orquestador | al limpiar la tarea |
| `reports/<tarea>-<ronda>.md` | orquestador (informe del dev o del integrador) | al limpiar la tarea |
| `reviews/<tarea>-<ronda>.md` (`-a`, `-b` con dos revisores) | orquestador | al limpiar la tarea |
| `pr-<tarea>.md` | dev (en modo paralelo, dentro de su worktree) | al limpiar la tarea o con el worktree |
| `stories/<slug>.md` | PO | cuando el issue ya existe (`clean-task.mjs --story <slug>`) |

Limpiar una tarea: `node .factory/bin/clean-task.mjs <tarea>`. Ver lo que sobra: `node .factory/bin/clean-task.mjs --list`.

## Decisiones

No se guardan en archivos locales. Cada decisión explícita del dueño va como comentario en el issue (si hay issue) y a Engram (`mem_save`, tipo `decision`).

## `.factory/state/backlog.md`

Lista priorizada: `#issue · título · bloqueado por · notas`. Máximo 1 tarea en cola por slot de dev. Quita la línea cuando la tarea arranca.
