---
description: AI Factory - encarga issues. Opciones - --paralelo, --dev, --pro, --agy, --agy-pro, --una-pr, --sin-pr, --base <rama>, --rama <rama de entrega> (p. ej. /feature --paralelo --una-pr 18 19)
agent: orchestrator
---
Ejecuta el ciclo de la AI Factory para: $ARGUMENTS

- **Modo:** `--paralelo` (o "en paralelo", "en worktrees") = worktrees; si no, directo, una tarea a la vez en la carpeta principal.
- **Agente:** `--dev` o `--pro` fuerzan ese agente para todas las tareas; sin opción, el orquestador elige con `.factory/reparto.md` y te dice por qué.
- `--agy` (o "con agy") = las tareas las hace `dev-agy` (Antigravity). `--agy-pro` = `dev-agy-pro`.
- **Entrega:** `--una-pr` = una sola PR para todo (rama de entrega con `--rama <nombre>` o la que propongas); `--sin-pr` = solo ramas revisadas; `--base <rama>` = rama destino de las PRs. Si no indico nada, usa `entrega_por_defecto` del perfil, y pregúntame antes de empezar si las tareas son de la misma épica, del mismo issue dividido o dependen entre sí.

Sigue la skill `ai-factory` (`references/orquestacion.md`): lee los issues, comprueba que están `factory:ready` (si no, lanza `po`), clasifica riesgo, recursos compartidos y dependencias, cuéntame el plan (modo, entrega, orden) y lanza el trabajo.
