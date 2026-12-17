# Comparar agentes (`/versus`)

Para saber qué agente (y modelo) hace mejor un tipo de tarea, la misma tarea se encarga a varios agentes a la vez y se comparan los resultados. Siempre en modo paralelo: cada participante en su worktree.

1. **La tarea.** Una de tres:
   - un issue real (`/versus dev,dev-pro 21`);
   - una tarea sintética que inventas tú: lanza `explore` para elegir algo realista del código, del tipo que te pidan (`/versus dev,dev-agy --sintetica schema`), y escribe la especificación con criterios verificables en `.factory/state/comparaciones/cmp-<n>.md`;
   - un tema que te dé el dueño (`--sintetica "<tema>"`), con el mismo procedimiento.
   Enséñale la especificación al dueño y espera su OK antes de lanzar nada. `<n>`: el siguiente número libre del issue de comparaciones.
2. **Participantes.** Claves `cmp-<n>-<agente>` (p. ej. `cmp-3-dev`), ramas `cmp/<n>-<agente>`, un worktree por participante desde la misma base. Mismo encargo para todos, palabra por palabra (solo cambian ruta y rama). Anota cada uno en `sesiones.md` con su modelo.
3. **Revisión ciega.** Cada participante, con una sesión nueva de `reviewer` que no sabe quién lo hizo, con las rondas normales. Después, una sesión más de `reviewer` recibe los diffs finales como "A", "B"… (orden al azar) y dice cuál es mejor y por qué.
4. **Verificación.** `integrator` en modo verificar con cada rama local (sin push).
5. **Resultado.** Te enseño una tabla (APTO a la primera, rondas, hallazgos, CI/verificación, duración, tokens, veredicto comparativo) y mi recomendación de ganador. Decide el dueño.
6. **Registro.** En el issue de comparaciones (etiqueta `factory:comparacion`; créalo la primera vez: "Comparaciones de agentes"): un comentario con la tabla y un bloque de métricas por participante, con el formato de `ai-factory/references/metricas.md` y `comparacion: {"id":"cmp-<n>","sintetica":…,"ganador":…}`.
7. **Después.**
   - Issue real: el ganador sigue el flujo normal (entrega y PR); en el bloque de métricas que le pasas para su PR, el mismo `comparacion`. Los demás no se entregan.
   - Sintética: nadie entrega nada.
   - Limpia con `clean-task` cada `cmp-<n>-<agente>` (y el ganador, después de su merge) y `cmp-<n>`. Las ramas `cmp/…` no las borras tú: dale al dueño la lista.
