---
description: AI Factory - encarga issues de GitHub. Directo por defecto; añade --paralelo para worktrees (p. ej. /feature --paralelo 12 15 18)
agent: orchestrator
---
Ejecuta el ciclo de la AI Factory para: $ARGUMENTS

Modo: si los argumentos incluyen `--paralelo` (o pido "en paralelo"/"en worktrees"), modo paralelo; si no, modo directo, una tarea a la vez en el checkout principal.

Sigue la skill `ai-factory` (`references/orquestacion.md`, secciones 0 a 2): lee los issues, comprueba que están `factory:ready` con criterios (si no, lanza `po`), clasifica riesgo y recursos compartidos, cuéntame el plan en pocas líneas y lanza el trabajo.
