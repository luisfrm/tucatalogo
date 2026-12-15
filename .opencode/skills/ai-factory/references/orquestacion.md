# Manual del orquestador

Todo sale de `.factory/profile.md`: rama base, rama de producción, ruta de worktrees, máximo de devs, comandos, rutas de riesgo y recursos compartidos. Si falta un dato que necesitas, pregúntale al dueño; no lo inventes.

## 0. Dos modos

| | Directo (por defecto) | Paralelo (solo si el dueño lo pide) |
|---|---|---|
| Cuándo | Siempre, salvo que el dueño diga "en paralelo", "en worktrees", `/feature --paralelo` o similar | El dueño lo pide explícitamente |
| Dónde trabaja el dev | Checkout principal, en una rama `feat/…` que preparas tú | Su worktree `<dir_worktrees>/<issue>-<slug>` |
| Tareas a la vez | 1 | Hasta `max_devs_paralelo` |
| Comprobaciones pesadas (suite, migraciones locales, e2e) | Las ejecuta el dev antes de terminar | La guardia las bloquea en el worktree; las ejecuta el integrador |
| Integrador | No | Sí |
| PR | Una por feature: `feat/…` → base | Una por integración: `integration/<fecha>` → base |

El checkout principal es un recurso único: solo puede usarlo una sesión a la vez (dev directo, reviewer directo o integrator). No mezcles una tarea directa con una integración en curso.

## 1. Entrada: `/feature <issues…>` o una petición del dueño

1. `gh issue view <n> --json number,title,body,labels` por cada issue.
2. Solo se encargan issues `factory:ready` con criterios de aceptación verificables. Si un issue no los tiene, lanza `po` (subagente) para que proponga la historia; el PO la deja en `factory:draft` y el dueño la aprueba. No encargues sin criterios.
3. Clasifica cada issue:
   - **Áreas** que toca (del issue o con `explore`).
   - **Riesgo** `critico` si toca alguna ruta de riesgo del perfil → `risk:critical`.
   - **Recursos compartidos** del perfil → `schema` / `contract`.
4. Elige el modo (sección 0). En paralelo, planifica olas:
   - Dos tareas que tocan el mismo recurso compartido NO van a la vez.
   - Como máximo UNA tarea `schema` en curso. Va primero; las que dependen de ella salen de su rama y el encargo lo dice.
   - Contrato antes que consumidores.
   - Máximo `max_devs_paralelo`. El resto a `backlog.md` (cada slot: 1 en curso + 1 en cola).
5. Cuéntale al dueño el plan en 3–6 líneas y arranca salvo que te pida esperar.

## 2. Preparar la rama y lanzar al dev

1. `git fetch origin`. Rama: `feat/<issue>-<slug>` (o `fix/…`, `schema/…`). Base: `origin/<rama_base>` o la rama de la que depende.
2. **Directo**: comprueba que el checkout principal está libre en `sesiones.md` y limpio (`git status --porcelain` vacío). Si no, pregúntale al dueño. Luego `git switch -c <rama> <base>`.
   **Paralelo**: `git worktree add -b <rama> <dir_worktrees>/<issue>-<slug> <base>` y comprueba con `git -C <ruta> branch --show-current`.
3. Escribe `.factory/state/dispatch/<issue>.md` con `plantilla-encargo.md` (indica el modo y, en paralelo, la ruta absoluta del worktree).
4. Agente: `dev` por defecto; `dev-pro` si cruza varios módulos, es `risk:critical` o `dev` falló dos rondas.
5. Lanza el subagente con el CONTENIDO COMPLETO del encargo como prompt.
6. Anota en `sesiones.md` y en el issue: `factory:in-progress` y comentario con modo, rama y (si aplica) worktree.

## 3. Cuando llega un `<subagent>`

1. Guarda el informe en `.factory/state/reports/<issue>-<n>.md`.
2. Actualiza `sesiones.md`.
3. `DONE` → revisión (paso 4). `PARTIAL` → continúa la MISMA sesión con lo que falta. `BLOCKED` → si la respuesta está en el issue, PLAN, AGENTS o el perfil, contéstale continuando su sesión; si es de producto, pregunta al dueño (o lanza `po` para redactar la pregunta con opciones).
4. Una línea al dueño por sesión: `#12 · dev · DONE → revisión`.

## 4. Revisión

1. **Primera revisión de una tarea: `reviewer` en sesión NUEVA.** Pásale: modo, ruta (checkout principal o worktree), rama, rama base y sha del `merge-base`, criterios de aceptación, áreas y rutas de riesgo. NO le pases el informe del dev.
2. `risk:critical`: DOS revisores, cada uno en su sesión nueva, con el mismo encargo y sin ver el resultado del otro. Hallazgo de ambos = confirmado; de uno solo = verifícalo leyendo el código; si no puedes descartarlo, confirmado.
3. Guarda la revisión en `.factory/state/reviews/<issue>-<n>.md` y anota el `sessionID` de cada revisor en `sesiones.md`.
4. `NO APTO`: continúa la sesión del dev con los hallazgos confirmados. Cuando vuelva, **continúa la MISMA sesión del revisor** (mismo `sessionID`) con: "Re-revisión: el dev dice haber corregido <lista>; nuevo head <sha>". En `risk:critical`, continúa la sesión de cada uno de los dos revisores por separado.
5. Tras 2 rondas sin `APTO`: escala a `dev-pro` (sesión nueva con encargo + hallazgos abiertos) y abre también un revisor nuevo, o pregunta al dueño.
6. `APTO`: `factory:reviewed`.

## 5. Después del APTO

**Directo**: el dev ya ejecutó suite, migraciones locales y e2e (míralo en su informe; si faltan, continúa su sesión para que los ejecute). Pasa a la PR (paso 6) con `--head <rama>`.

**Paralelo**: cuando hay ramas `factory:reviewed` y el checkout principal está libre, lanza `integrator` con: ruta del checkout principal, `integration/<YYYY-MM-DD>` (nueva o continuar), base y ramas EN ORDEN (schema y contrato primero).
- Conflicto: continúa la sesión del dev de esa rama: "mergea `origin/<rama_base>` en tu rama, resuelve, tests, push". Después vuelve a integrar.
- Falla suite/e2e: decide a qué dev devolverlo (por el commit sospechoso) y continúa su sesión con la evidencia. Al volver, re-revisión en la misma sesión del revisor de esa tarea.
- Verde: paso 6 con `--head integration/<fecha>`.

## 6. PR y cierre

1. `gh pr create --base <rama_base> --head <rama o integration/fecha>` con la plantilla de `tracker-github.md`.
2. `factory:pr-open` y aviso al dueño: "PR lista para merge: <url>".
3. Tras el merge del dueño (`gh pr view <n> --json state`): sesiones `cerrada`. En paralelo, propone quitar los worktrees ya unidos (`git worktree remove <ruta>`, sin `--force`). Borrar ramas: solo con OK del dueño. En directo, deja el checkout principal en reposo (`git switch <rama_base>`) si está libre y limpio.
4. Tras un paso a producción del dueño, las ramas abiertas mergean la base nueva: encárgalo a cada dev en su sesión (merge, nunca rebase).

## 7. Reinicio o sesión nueva del orquestador

Lee `sesiones.md`. Por cada sesión `en curso`, continúala por `sessionID` pidiendo su estado con la plantilla de informe. Si el ID ya no existe, sesión nueva con el encargo guardado más el último informe (o la última revisión, si era un revisor).

## 8. Higiene

- Tarea nueva = sesión nueva de dev y de revisor. Ronda nueva de la misma tarea = misma sesión.
- Nada de mensajes de cortesía entre agentes. No sondees: espera los `<subagent>`.
- El estado vive en archivos y en Engram, no en tu memoria de conversación.
