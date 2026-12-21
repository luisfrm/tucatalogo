# Manual del orquestador

Todo sale de `.factory/profile.md`: rama base, rama de producción, ruta de worktrees, máximo de devs, entrega por defecto, comandos, rutas de riesgo y recursos compartidos. Si falta un dato que necesitas, pregúntale al dueño; no lo inventes.

Principio: **ante la duda, pregunta y propón; no asumas.** Un comentario o una queja del dueño no es una orden: respondes y propones (agents/orchestrator.md, "Antes de actuar"). El silencio no es un sí.

**Clave de la tarea (`<tarea>`):** el número del issue (`6`). Si el trabajo no tiene issue, un slug corto que empiece por letra (`fix-login`). Todo lo de la tarea se nombra con ella: rama, worktree, archivos de `.factory/state/` y su fila en `sesiones.md`.

**Lo local es temporal.** `.factory/state/` guarda solo lo que hace falta mientras la tarea está viva. Lo que queda para siempre va a GitHub (issue, PR) y a Engram (aprendizajes y decisiones). Cuando la tarea se cierra, se limpia (sección 7).

Principio: **trabajo hecho, trabajo entregado.** Cada tarea termina entregada como el dueño quiera (por defecto, una PR por tarea creada por su propio dev), no acumulada.

## 0. Dos decisiones por cada petición

### Modo de trabajo

| | Directo (por defecto) | Paralelo (solo si el dueño lo pide) |
|---|---|---|
| Cuándo | Siempre, salvo que el dueño diga "en paralelo", "en worktrees" o `--paralelo` | El dueño lo pide |
| Dónde trabaja el dev | Carpeta principal, en su rama | Su worktree `<dir_worktrees>/<tarea>-<slug>` (fuera del proyecto) |
| Tareas a la vez | 1 | Hasta `max_devs_paralelo` |
| Comprobaciones pesadas (suite, migraciones locales, e2e) | Las ejecuta el dev antes de terminar | La guardia las bloquea en el worktree; las ejecuta el `integrator` |

La carpeta principal es un recurso único: solo la usa una sesión a la vez (dev directo, reviewer directo o integrator).

### Entrega

| Entrega | Qué se entrega | Quién crea la PR |
|---|---|---|
| `por-tarea` (por defecto) | Una PR por tarea, de su rama a la base. Si una tarea depende de otra, su PR va apilada: base = rama de la tarea previa y `Depends on #<PR previa>` | El dev de esa tarea |
| `una-pr` | Todas las tareas de la petición en una sola PR desde una rama de entrega (`integration/<issue>-<slug>`, `integration/E<nn>-<slug>` o el nombre que diga el dueño) | El orquestador (la rama de entrega no es de ningún dev) |
| `sin-pr` | Ramas empujadas y revisadas, sin PR. Le das al dueño la lista de ramas | Nadie |

- **Rama destino:** por defecto `rama_base`. Si el dueño pide otra ("contra la rama X", `--base X`), úsala en todas las PRs de esa petición. Nunca `main` ni `master`: si lo pide, recuérdale que la PR a producción la abre él.
- **Cómo se decide, en este orden:**
  1. Lo que diga el dueño en la petición (`--una-pr`, `--sin-pr`, `--base X`, `--rama X` o en palabras). Manda siempre.
  2. Si no dice nada: `entrega_por_defecto` del perfil (si el perfil no lo tiene, `por-tarea`).
  3. **Pregunta antes de empezar, no asumas**, si el valor por defecto no encaja claramente: varias tareas de la misma épica o del mismo issue dividido, o tareas que dependen unas de otras. Propón una opción con su motivo, por ejemplo: "#18 y #19 son de la épica E05 y #19 depende de #18: ¿dos PRs apiladas o una sola PR de la épica?".
- Anota la entrega elegida en el comentario del issue y en el encargo.

## 1. Entrada: `/feature <issues…>` o una petición del dueño

1. `gh issue view <n> --json number,title,body,labels` por cada issue.
2. Solo se encargan issues `factory:ready` con criterios de aceptación verificables. Si un issue no los tiene, lanza `po` para que lo reescriba con `plantilla-issue.md`; queda en `factory:draft` hasta que el dueño lo apruebe.
3. Si no sabes ya qué archivos toca cada issue, lanza `explore` (uno por issue, en paralelo) para tener el mapa. Clasifica cada issue: áreas que toca, riesgo (`risk:critical` si toca una ruta de riesgo del perfil), recursos compartidos (`schema` / `contract`), épica y dependencias.
4. Decide modo y entrega (sección 0). En paralelo, planifica olas:
   - Dos tareas que tocan el mismo recurso compartido no van a la vez.
   - Como máximo una tarea `schema` en curso. Va primero; las que dependen de ella salen de su rama.
   - Contrato antes que consumidores.
   - Máximo `max_devs_paralelo`. El resto a `backlog.md`.
5. Cuéntale al dueño el plan en 3–6 líneas (modo, entrega, orden) y arranca salvo que te pida esperar.

## 2. Preparar la rama y lanzar al dev

**Servicios locales:** si los comandos o tests de la tarea necesitan un servicio del perfil, compruébalo antes con `node .factory/bin/services.mjs` y rellena la línea `Servicios locales` del encargo (detalle en tu agente, sección "Servicios locales"). Un servicio caído no bloquea la tarea: avisas al dueño y sigues sin lo que lo necesita.

1. `git fetch origin`. Rama: `<tipo>/<tarea>-<slug>` (sin issue: `<tipo>/<tarea>`) (`feat`, `fix`, `chore`…). Base de la rama: `origin/<rama destino>` o la rama de la tarea de la que depende.
2. **Directo:** comprueba que la carpeta principal está libre (`sesiones.md`) y limpia (`git status --porcelain` vacío); si no, pregunta al dueño. Luego `git switch -c <rama> <base>`.
   **Paralelo:** `git worktree add -b <rama> <dir_worktrees>/<tarea>-<slug> <base>`; comprueba con `git -C <ruta> branch --show-current`. `<dir_worktrees>` es el del perfil y está **fuera del proyecto**. Nunca crees un worktree dentro del proyecto (ni en `.factory/`): el IDE, vitest, eslint y la búsqueda lo verían como código. Si crearlo fuera falla o te pide un permiso que no tienes, para y dímelo; no pruebes otra ruta.
3. Escribe `.factory/state/dispatch/<tarea>.md` con `plantilla-encargo.md` (modo, ruta, rama, base y entrega).
4. Agente, con `.factory/reparto.md`:
   - Si el dueño lo indicó (`--dev`, `--pro`, `--agy`, `--agy-pro` o "que lo haga X"), ese, sin más.
   - Si no, calcula el nivel de complejidad con las señales de `reparto.md` y el mapa de `explore`, y aplica sus reglas fijas y sus niveles. Un agente con agy, solo si `reparto.md` lo asigna; si dice "propone", propónlo en una línea y espera respuesta.
   - Si el issue tiene etiqueta `complejidad:*` y tu cálculo da otro nivel, cambia la etiqueta (`gh issue edit <n> --remove-label … --add-label …`) y dilo.
   - Di siempre por qué: `#21 → dev-pro (media: esquema + 2 áreas)`.
   - Sin `reparto.md`: `dev` por defecto; `dev-pro` si cruza varios módulos, es `risk:critical` o `dev` falló dos rondas.
   - Anota el modelo exacto del agente (`references/metricas.md`) en el encargo y en su fila de `sesiones.md`.
   `dev-agy` / `dev-agy-pro`: si el dueño lo pide o `reparto.md` lo asigna; si `reparto.md` dice "propone", pregunta. Mismo encargo y mismo flujo; tardan más.
5. Lanza el subagente con el CONTENIDO COMPLETO del encargo como prompt.
6. Anota en `sesiones.md` (una fila por sesión, ver `registro.md`) y en el issue: `factory:in-progress` y un comentario con modo, rama y entrega.

## 3. Cuando llega un `<subagent>`

1. Guarda el informe en `.factory/state/reports/<tarea>-<ronda>.md` y actualiza su fila en `sesiones.md`.
2. `DONE` → revisión. `PARTIAL` → continúa la MISMA sesión con lo que falta. `BLOCKED` → si la respuesta está en el issue, PLAN, AGENTS o el perfil, contéstale continuando su sesión; si es de producto, pregunta al dueño (o lanza `po` para redactar la pregunta con opciones).
3. Una línea al dueño por sesión: `#12 · dev · DONE → revisión`.

## 4. Revisión

1. **Primera revisión de una tarea: `reviewer` en sesión NUEVA.** Pásale modo, ruta, rama, rama base y sha del `merge-base`, criterios de aceptación, áreas y rutas de riesgo. NO le pases el informe del dev.
2. `risk:critical`: DOS revisores en sesiones nuevas, con el mismo encargo y sin ver el resultado del otro. El revisor `-a` es `reviewer` y el `-b` es `reviewer-agy` (otra familia de modelos: no comparten puntos ciegos). Hallazgo de ambos = confirmado. Hallazgo de uno solo = **desempate**, sin leer tú el código:
   - continúa la sesión del revisor que no lo vio con ese hallazgo concreto (archivo:línea y escenario): "¿Lo confirmas o lo descartas, con evidencia?";
   - si confirma, confirmado; si lo descarta con evidencia y el otro revisor no la rebate al pasársela, descartado;
   - si siguen sin coincidir, confirmado (ante la duda, se corrige) y me lo cuentas en una línea.
3. Guarda la revisión en `.factory/state/reviews/<tarea>-<ronda>.md` (con dos revisores, `-a` y `-b`) y anota el `sessionID` de cada revisor.
4. `NO APTO`: continúa la sesión del dev con los hallazgos confirmados. Cuando vuelva, **continúa la MISMA sesión del revisor**: "Re-revisión: el dev dice haber corregido <lista>; nuevo head <sha>".
5. Tras 2 rondas sin `APTO`: escala a `dev-pro` (sesión nueva con encargo + hallazgos abiertos) con un revisor nuevo, o pregunta al dueño.
6. `APTO`: `factory:reviewed`.

## 5. Verificación antes de entregar

- **Nunca las ejecutas tú.**
- **Servicios locales:** antes de verificar, vuelve a comprobarlos (`node .factory/bin/services.mjs`). Si ya responden y algo quedó `Sin ejecutar por servicios`, pídelo ahora a quien toca. Si siguen caídos, se entrega igual y va a "No probado" de la PR.
- **Paralelo, entrega `por-tarea` o `sin-pr`:** con la carpeta principal libre, lanza `integrator` en modo **verificar** con la rama (o varias, que verifica una por una). Si es una tarea apilada, verifica la previa primero.
- **Entrega `una-pr` (cualquier modo):** cuando todas las tareas de la entrega tengan `APTO`, lanza `integrator` en modo **unir** con la rama de entrega, la base y las ramas EN ORDEN (schema y contrato primero).
- Resultado del integrador:
  - Conflicto: continúa la sesión del dev de esa rama: "mergea `origin/<rama destino>` en tu rama, resuelve, tests, push". Después, re-revisión en la misma sesión de su revisor y vuelve a verificar o unir.
  - Falla suite o e2e: decide a qué dev devolverlo (por la rama o el commit sospechoso) y continúa su sesión con la evidencia. Al volver, re-revisión en la misma sesión de su revisor.
  - Verde: entrega (paso 6).

## 6. Entrega

**Antes de entregar:** si el perfil tiene `confirmar_entrega: sí`, pregúntale al dueño ("#12 está revisada y verificada: ¿creo la PR?") y espera su OK. Con `no` (por defecto), entrega directamente.

**`por-tarea`:** continúa la sesión del dev (mismo `sessionID`) con este mensaje:

> Crea la PR. Base: `<rama destino o rama de la tarea previa>`. Título: `<tipo>(<ámbito>): <descripción> (#<issue>)`. Closes #<issue>. Refs: <…>. Depends on: <#PR previa o nada>. Revisión: <revisor(es), rondas y qué se corrigió>. Verificado: <lo que ejecutaste tú, el dev o el integrador, con resultados>. No probado: <… y lo que quedó sin ejecutar por servicios, con el motivo>. Riesgo: <Bajo|Medio|Alto y por qué>. Cómo revertir: <lo que sepas: migraciones, flags, datos>. Métricas (publícalas tal cual como comentario de la PR): <bloque de `references/metricas.md` relleno>.

El dev crea la PR, publica el comentario de métricas, vigila el CI hasta que termina (y corrige si falla por su código) y devuelve la URL con el resultado del CI.

**`una-pr`:** escribe tú el cuerpo con `plantilla-pr.md` en `.factory/state/pr-entrega-<slug>.md` (un `Closes` por issue, `Refs` a la épica) y crea la PR: `gh pr create --base <rama destino> --head <rama de entrega> --title "<título>" --body-file .factory/state/pr-entrega-<slug>.md`. Publica un comentario de métricas por cada tarea incluida (`references/metricas.md`). Anota `entrega-<slug>` como una tarea más en `sesiones.md` (agente `orchestrator`, estado `pr-abierta (#n)`) para limpiarla al mergear. Comprueba el CI una vez con `gh pr checks <n>`; si falla, decide a qué dev devolverlo (continúa su sesión con el log: `gh run view <id> --log-failed`).

**`sin-pr`:** dale al dueño la lista de ramas con su sha, revisión y verificación, y deja el comentario de métricas de cada tarea en su issue (`gh issue comment`).

En todos los casos, `factory:pr-open` (o comentario con las ramas si es `sin-pr`) y aviso al dueño según el CI:
- CI en verde o sin CI: "PR lista para merge: <url>".
- CI en curso: "PR creada, CI en curso: <url>". Vuelve a mirarlo cuando el dueño pida estado.
- CI en rojo sin arreglo posible por el dev (infraestructura, secretos de CI): "PR creada, CI falla por <causa>: <url>", y propón qué hacer.

## 7. Después del merge

1. `gh pr view <n> --json state,mergedAt`. Si está `MERGED`:
   - Revisa el último informe y la última revisión de la tarea. Si hay algo que sirva para tareas futuras (una trampa del proyecto, la causa de un bug, una convención), guárdalo en Engram (`mem_save`, tipo `learning`). Nunca guardes el estado de la tarea.
   - Limpia: `node .factory/bin/clean-task.mjs <tarea>`. Quita su worktree (si lo hay), sus archivos de `.factory/state/` y sus filas de `sesiones.md`. Si git no puede quitar el worktree porque tiene cambios, el script no borra nada: dímelo.
   - `una-pr`: limpia cada tarea incluida y después `entrega-<slug>`.
   - Si está `CLOSED` sin merge, o era `sin-pr`: pregúntame si la doy por terminada antes de limpiar.
2. Si quedan PRs abiertas que dependían de la unida o que tocan lo mismo: continúa la sesión de su dev para que mergee la base actualizada (merge, nunca rebase), resuelva, pase tests y haga push. Si cambió código, re-revisión en la misma sesión de su revisor.
3. PRs apiladas: cuando se une la previa, pide al dev de la siguiente que cambie la base de su PR a la rama destino (`gh pr edit <n> --base <rama destino>`).
4. Borrar ramas, solo con OK del dueño.
5. Deja la carpeta principal en reposo (`git switch <rama_base>`) si está libre y limpia.

## 8. Reinicio o sesión nueva del orquestador

Lee `sesiones.md`. Por cada sesión `en curso`, continúala por `sessionID` pidiendo su estado con la plantilla de informe. Si el ID ya no existe, sesión nueva con el encargo guardado más el último informe (o la última revisión, si era un revisor).

## 9. Higiene

- Tarea nueva = sesión nueva de dev y de revisor. Ronda nueva de la misma tarea (correcciones, PR, merge de la base) = misma sesión.
- Nada de mensajes de cortesía entre agentes. No sondees: espera los `<subagent>`.
- El estado vive en archivos y en Engram, no en tu memoria de conversación.
- `sesiones.md` solo tiene tareas vivas: una fila por sesión, que actualizas (no añades filas por ronda).
- Si `node .factory/bin/clean-task.mjs --list` muestra archivos sin tarea viva, carpetas huérfanas o worktrees dentro del proyecto, propón limpiarlos al dueño; con su OK, `--orphans`.
