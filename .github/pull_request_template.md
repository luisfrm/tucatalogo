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

## Cómo revertir

<qué hace falta para deshacer el cambio si el `git revert` no basta>.

## Riesgo

<Bajo | Medio | Alto>.
- <qué puede romperse y qué lo mitiga>.
```
