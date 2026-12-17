# Informe de rendimiento (`/audit-agents-perform`)

1. Ejecuta `node .factory/bin/metricas.mjs informe` (con `--desde <fecha>` o `--etiqueta-bug <etiqueta>` si el dueño los da). Las cuentas son del script: no recalcules nada.
2. Enseña las tablas tal cual y debajo tu lectura:
   - qué agente y modelo rinde mejor en cada nivel de complejidad, tipo y riesgo. Mira sobre todo APTO a la primera, bloqueante+alto por tarea, CI a la primera y revert/bug en 30 días; duración y tokens solo como desempate de coste;
   - compara solo dentro del mismo nivel de complejidad: un agente que recibe las tareas difíciles no es peor por tener más rondas;
   - dónde no hay datos suficientes (⚠) y qué `/versus` los conseguiría antes;
   - cada fila es un modelo exacto: si el modelo de un agente cambió en el periodo, son filas distintas.
3. Termina con los cambios que propones para `.factory/reparto.md` (pesos, niveles o reglas fijas), cada uno con su motivo en una línea y los datos que lo apoyan, y pregunta "¿Lo aplico?". Con el OK, edita `reparto.md` poniendo el motivo junto a la regla cambiada. No propongas cambios con grupos marcados ⚠.
