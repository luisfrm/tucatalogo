# Registro de sesiones (`.factory/state/sesiones.md`)

Solo lo escribe el orquestador. Una fila por sesión de subagente. Nunca borres filas: cambia el estado.

```markdown
| issue | agente | sessionID | rama | worktree | ronda | estado | actualizado |
|---|---|---|---|---|---|---|---|
| #12 | dev | ses_xxx | feat/12-logo | /abs/repo.worktrees/12-logo | 1 | en curso | 2026-12-15 10:40 |
| #12 | reviewer | ses_yyy | feat/12-logo | /abs/repo.worktrees/12-logo | 1 | en espera (NO APTO) | 2026-12-15 11:05 |
| #12 | dev | ses_xxx | feat/12-logo | /abs/repo.worktrees/12-logo | 2 | en curso | 2026-12-15 11:06 |
| #12 | reviewer | ses_yyy | feat/12-logo | /abs/repo.worktrees/12-logo | 2 | pendiente | 2026-12-15 11:06 |
| #20 | dev | ses_aaa | feat/20-precios | principal | 1 | en curso | 2026-12-15 11:10 |
| #12 | integrator | ses_zzz | feat/12-logo | principal | 1 | cerrada (verificar: VERDE) | 2026-12-15 12:00 |
| #12 | dev | ses_xxx | feat/12-logo | /abs/repo.worktrees/12-logo | 3 | cerrada (PR #34) | 2026-12-15 12:20 |
```

Estados: `en curso`, `pendiente`, `en espera`, `esperando dueño`, `bloqueada`, `cerrada (<resultado>)`.

Reglas:
- Ronda nueva del MISMO dev en la MISMA tarea: mismo `sessionID`, fila nueva con `ronda` +1.
- Primera revisión de una tarea: `sessionID` nuevo. Re-revisiones de esa tarea: el MISMO `sessionID` del revisor, fila nueva con `ronda` +1.
- Tarea nueva: siempre `sessionID` nuevo (dev y revisor).
- Columna `worktree`: ruta del worktree en modo paralelo; `principal` en modo directo.

## `.factory/state/decisions.jsonl`

Una línea por decisión:

```json
{"id":"D-2026-12-15-01","fecha":"2026-12-15","quien":"orchestrator|dueño","issue":12,"que":"...","por_que":"...","revertir":"..."}
```

## `.factory/state/backlog.md`

Lista priorizada: `#issue · título · bloqueado por · notas`. Máximo 1 tarea en cola por slot de dev.
