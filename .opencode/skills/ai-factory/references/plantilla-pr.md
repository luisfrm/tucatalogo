# Plantilla de PR

**Rama:** `<tipo>/<issue>-<slug>`

**Título:** `<tipo>(<ámbito>): <descripción> (#<issue>)`

```markdown
Closes #<issue>
Refs #<relacionadas>
Depends on #<pr previa>

## Qué hace

<Una o dos frases con el efecto principal.>

- **`<fichero o componente>`:** <qué cambia>.
- **<comportamiento>:** <qué pasa en cada caso, incluidos los fallos>.
- **Configuración:** <variables nuevas y valores por defecto>.

## Decisiones

El detalle está en [el comentario de #<issue>](<enlace>). En resumen:

1. <decisión 1>.
2. <decisión 2>.

**Pendiente, en #<seguimiento>:** <lista>.

## Verificado en entorno real

- <qué se comprobó y qué devolvió>.

## Tests

| Comprobación | Base | Esta PR |
|---|---|---|
| `<comando de tests>` | <n> pasan | <n> pasan |
| `<comando de lint>` | <n> | <n> |

Tests nuevos:
- `<ruta del test>`: <casos>.

## Revisión

- <quién o qué revisó y qué se corrigió>.

## No probado

- <qué no se pudo probar y por qué>.

## Riesgo

<Bajo | Medio | Alto>.
- <qué puede romperse y qué lo mitiga>.

## Cómo revertir

- <revertir el merge: `git revert -m 1 <sha del merge>`>.
- <migraciones, datos o configuración que no se deshacen con el revert, y qué hacer con ellos>.
```

---

## Quién la rellena y con qué

Entrega `por-tarea`: el dev de la tarea, con su informe y los datos que le pasa el orquestador. Entrega `una-pr`: el orquestador, con los informes de todos los devs y del integrador.

- **Rama y título:** `<tipo>` es `feat`, `fix`, `chore`, `docs`, `refactor` o `test`; `<ámbito>` es la app o paquete principal (`api`, `web`, `db`…).
- **`Closes` / `Refs` / `Depends on`:** `Closes` solo para los issues que la PR termina; `Refs` para relacionados; `Depends on` si la PR necesita otra que aún no está unida. Quita las líneas que no apliquen.
- **Qué hace:** sale del informe del dev (o de todos, en `una-pr`).
- **Decisiones:** enlaza el comentario del issue donde se registraron. Si quedó algo para más tarde, abre o enlaza un issue de seguimiento.
- **Verificado en entorno real:** solo lo que alguien ejecutó de verdad (e2e, migraciones locales, prueba manual). Si no hubo nada, escribe "Nada todavía" y explícalo en "No probado".
- **Tests:** "Base" es el resultado en la rama base antes del cambio y "Esta PR" el resultado con el cambio (de los informes del dev y del integrador). Nunca inventes números: si falta un dato, pon "sin dato".
- **Revisión:** qué revisor, cuántas rondas y qué se corrigió (el orquestador lo tiene en `.factory/state/reviews/` y se lo pasa al dev). Es lo único que queda de la revisión cuando la tarea se limpia: incluye los hallazgos que quedaron sin corregir.
- **No probado:** lo que los informes marcan como INFERIDO o no verificable, y lo que no se ejecutó porque un servicio local no estaba disponible (línea "Sin ejecutar por servicios" de los informes), con el motivo: "Tests de integración de api-worker: no ejecutados, docker no disponible".
- **Riesgo:** Alto si toca una ruta de riesgo del perfil (`risk:critical`) o migraciones; Medio si cambia un contrato compartido; Bajo en el resto.
- **Cómo revertir:** siempre. Si hay migraciones, explica si son compatibles hacia atrás (el revert del código basta) o qué hay que hacer con el esquema y los datos. Si hay feature flag, di cuál apagar.
- Sin atribución a IA en el cuerpo ni en los commits (qué agente y modelo la hizo queda en el comentario de métricas que deja el orquestador). Sin secretos ni datos reales.
- Quita los textos `<...>` y las secciones que no apliquen; no dejes huecos sin rellenar.
