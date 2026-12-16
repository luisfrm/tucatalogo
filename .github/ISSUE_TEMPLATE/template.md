# Plantilla de issue

## Requerimiento

**Título:** `<qué se quiere, en una frase>`

```markdown
**Épica:** E<nn> — <nombre de la épica>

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
