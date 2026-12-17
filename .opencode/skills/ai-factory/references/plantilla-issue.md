# Plantilla de issue

## Requerimiento

**Título:** `<qué se quiere, en una frase>`

```markdown
**Épica:** E<nn> — <nombre de la épica>
**Complejidad:** <baja | media | alta> (<señales de `.factory/reparto.md` que suman>)

## Contexto

<Por qué hace falta y qué tiene que cumplir, en una o dos frases.>

## Criterios de aceptación

- [ ] <criterio 1>
- [ ] <criterio 2>
- [ ] <criterio 3>

## Evidencia

<Documento, sección o fuente que respalda el requerimiento.>

> Parte de la épica #<n>.
```

---

## Bug

**Título:** `<qué falla, en una frase>`

```markdown
**Épica:** E<nn> — <nombre de la épica>
**Complejidad:** <baja | media | alta> (<señales de `.factory/reparto.md` que suman>)

## Contexto

<Qué pasa, cuándo pasa y qué consecuencia tiene.>

- <síntoma 1>;
- <síntoma 2>.

<Cómo se encontró.>

## Criterios de aceptación

- [ ] <comportamiento correcto que tiene que darse>
- [ ] <caso que tiene que quedar cubierto por un test>

## Evidencia

<Log, prueba, documento o issue donde se ve el fallo.>

> Parte de la épica #<n>.
```

---

## Seguimiento

**Título:** `E<nn> #<issue>: <qué queda>`

```markdown
Seguimiento de #<issue> tras <trabajo o rama de la que sale>.

## Contexto

<Qué quedó hecho y qué falta por verificar o decidir:>
- <pieza 1>;
- <pieza 2>.

## Alcance

- [x] <hecho>.
- [ ] <pendiente>.
- [ ] <pendiente>. Pendiente de decisión.

## Criterios de aceptación

- [ ] <lo que hay que comprobar o decidir para cerrarla>
- [ ] <…>

## Decisiones pendientes

1. <pregunta 1>
2. <pregunta 2>

## Evidencia

<Dónde están las revisiones, pruebas o fuentes.>
```

---

## Épica

**Título:** `[E<nn>] <tema>: <objetivo>`

```markdown
## Por qué

<Problema que resuelve la épica y qué pasa si no se hace.>

## Resultado esperado

<Cómo queda todo cuando la épica se cierra.>

## Issues

- [ ] #<n> <qué>
- [ ] #<n> <qué>
- [ ] #<n> <qué>

## Evidencia

<Documento o fuente de la que sale la épica.>
```

---

## Cómo la usa el PO

- **Elige el tipo:** Requerimiento (algo nuevo), Bug (algo que falla), Seguimiento (lo que quedó pendiente de otro issue) o Épica (agrupa varios issues con un objetivo común).
- **Épicas:** numeración `E<nn>` correlativa. Busca la última con `gh issue list --search "[E" --state all` antes de crear una nueva. Cada issue de una épica lleva su línea `**Épica:**` y el `> Parte de la épica #<n>.`, y se añade a la lista `## Issues` de la épica (edítala). Un issue suelto sin épica: quita esas dos líneas.
- **Criterios de aceptación:** cada uno verificable por un test o una comprobación concreta, con datos si aplica (entradas y resultado esperado). Incluye al menos un caso negativo (entrada inválida, sin permiso, otro tenant/tienda) cuando tenga sentido.
- **Evidencia:** obligatoria. Sección de `PLAN.md`, documento, log o issue. Sin evidencia no hay issue: pregunta al dueño.
- **Tamaño:** un Requerimiento o Bug debe caber en una tarea de un dev. Si no cabe, conviértelo en una Épica con varios issues.
- **Complejidad:** calcula el nivel con las señales y los niveles de `.factory/reparto.md` y escríbelo en la línea `**Complejidad:**` con las señales que suman. Añade la etiqueta `complejidad:<nivel>`; si la etiqueta no existe en el repo, deja solo la línea y avísalo. Si no existe `.factory/reparto.md`, quita la línea.
- **Etiquetas al crear:** `factory:draft` + `complejidad:<nivel>` + `risk:critical` si toca una ruta de riesgo del perfil + `schema` / `contract` si toca recursos compartidos. Las dependencias entre issues, en el Contexto ("Depende de #n").
- Sin datos reales ni secretos. Quita los textos `<...>` y las líneas que no apliquen.
