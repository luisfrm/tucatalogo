---
description: AI Factory - estado de todas las sesiones, revisiones, integraciones y lo que espera del dueño
agent: orchestrator
---
Dame el estado de la fábrica:

1. Tabla de `.factory/state/sesiones.md`. Antes, por cada tarea con `pr-abierta (#n)`, mira `gh pr view <n> --json state`: las `MERGED` las limpias (manual, sección 7) y me dices cuáles; las `CLOSED` sin merge me las preguntas.
2. Issues con etiquetas `factory:*` (`gh issue list --label ...`).
3. PRs abiertas de la fábrica (`gh pr list --state open`), con su issue y si esperan merge, correcciones o una PR previa.
4. Si `node .factory/bin/clean-task.mjs --list` muestra archivos sin tarea viva o worktrees dentro del proyecto, dímelo y propón limpiarlos.
5. Lo que espera de mí: decisiones pendientes (numeradas, con opciones y tu recomendación) y PRs listas para merge.

Si una sesión `en curso` lleva mucho sin informar, continúala pidiendo su estado antes de responder. $ARGUMENTS
