# Métricas de cada tarea (registro)

Cada tarea entregada deja en GitHub un comentario con quién la hizo, con qué modelo y cómo fue la revisión. Así se puede saber después qué agente y modelo trabaja mejor (`/audit-agents-perform`), aunque cambies los modelos de los agentes. No va a Engram ni al código.

## Quién lo escribe y dónde
- **Por tarea:** quien crea la PR, justo después de crearla: el `dev`/`dev-pro` con `gh pr comment`, o el script de `dev-agy`/`dev-agy-pro`. El bloque se lo pasa el orquestador en el mensaje "Crea la PR"; quien lo publica no lo cambia (solo `dev-agy` rellena `tokens`).
- **`una-pr`:** el orquestador, un comentario por tarea en la PR de entrega.
- **`sin-pr`:** el orquestador, en el issue de cada tarea (`gh issue comment`).
- **`/versus`:** ver la skill `factory-versus`.

## El modelo se anota al lanzar
Al lanzar cada subagente, el orquestador anota su modelo exacto en el encargo y en su fila de `sesiones.md` (`agente · modelo`):
- `dev`, `dev-pro`, `reviewer`, `integrator`: la línea `model:` de `.opencode/agents/<agente>.md`; si no tiene, el `model` de `opencode.jsonc`; si tampoco, `por defecto`.
- `dev-agy`, `dev-agy-pro`, `reviewer-agy`: la línea `Tu modelo de agy:` de su archivo en `.opencode/agents/`.
Copia el valor exacto, con su variante (p. ej. `opencode-go/deepseek-v4.1-flash#high`).

## Formato
Una línea para personas y el bloque para el script, en JSON válido y en una sola línea:

```markdown
**AI Factory · métricas** · #12 · dev (`opencode-go/deepseek-v4.1-flash#high`) · revisión: reviewer (`…`) · 2 rondas · complejidad media
<!-- ai-factory:metricas v1 {"tarea":"12","agente":"dev","modelo":"opencode-go/deepseek-v4.1-flash#high","revisor":"reviewer","revisor_modelo":"…","revisor2":null,"revisor2_modelo":null,"tipo":"feature","areas":["app:panel"],"riesgo":"normal","complejidad":"media","modo":"directo","rondas":2,"apto_ronda1":false,"hallazgos":{"bloqueante":0,"alto":1,"medio":2,"bajo":0},"hallazgos_descartados":0,"blocked":0,"duracion_min":74,"tokens":null,"comparacion":null} -->
```

## Cómo rellena el orquestador cada campo
- `tarea`, `agente`, `modelo`: de la fila del dev en `sesiones.md`. `revisor`/`revisor_modelo` (y `revisor2…` si hubo dos): de la fila del revisor; si no hubo, `null`.
- `tipo`: `feature`, `fix`, `refactor`, `schema`, `contract`, `ui`, `docs`, `chore`, `test`. `areas`: etiquetas `app:*` del issue (o las carpetas principales tocadas). `riesgo`: `normal` o `critico`. `complejidad`: el nivel con el que elegiste agente (`.factory/reparto.md`). `modo`: `directo` o `paralelo`.
- `rondas`: rondas de revisión hasta el APTO final. `apto_ronda1`: si la primera revisión fue APTO.
- `hallazgos`: suma de todas las rondas, con las severidades de `plantilla-revision.md`. `hallazgos_descartados`: los que el desempate o el dueño dieron por no válidos.
- `blocked`: veces que el dev devolvió BLOCKED. `duracion_min`: desde que lanzaste al dev hasta su último DONE, con las fechas de `sesiones.md`. `tokens`: `null` (los rellena `dev-agy`; opencode no los da).
- `comparacion`: `null` fuera de `/versus`.
- Nunca inventes un dato: si falta, `null`.

El CI, si se mergeó, el tamaño de la PR, los reverts y los bugs posteriores no se escriben: el informe los saca de GitHub.
