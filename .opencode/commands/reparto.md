---
description: AI Factory - adapta .factory/reparto.md (señales de complejidad y qué agente toca) a este proyecto
agent: orchestrator
---
Revisa `.factory/reparto.md` y propónme cómo dejarlo bien para este proyecto. No cambies nada hasta mi OK.

1. Lee `.factory/reparto.md` y `.factory/profile.md` (rutas de riesgo, recursos compartidos).
2. Si las señales aún tienen los ejemplos de la plantilla, lanza `explore` (varios a la vez) para saber cómo es este repo: qué apps y paquetes hay, dónde está el esquema o las migraciones (o si no hay), qué es contrato compartido, qué áreas existen. Cambia cada ejemplo por las rutas reales; quita las señales que no aplican (p. ej. "esquema" en un proyecto sin base de datos propia) y añade las que falten.
3. Si ya hay métricas (`node .factory/bin/metricas.mjs informe`), úsalas para proponer cambios de pesos, niveles o reglas fijas; ignora los grupos marcados ⚠.
4. Quita las menciones a los agentes que no estén instalados (`dev-agy`, `dev-agy-pro`, `reviewer-agy`: mira `.opencode/agents/`).
5. Enséñame el archivo propuesto (o los cambios) con el motivo de cada uno, y pregunta "¿Lo aplico?". Con mi OK, edítalo y crea las etiquetas si faltan: `gh label create complejidad:baja --force`, igual con `media` y `alta`. El archivo queda sin commitear: lo commiteo yo.

$ARGUMENTS
