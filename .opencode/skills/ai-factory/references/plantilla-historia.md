# Plantilla de historia (PO → GitHub Issue)

Título: `<verbo> <qué> (<área>)`, p. ej. "Permitir subir el logo de la tienda (panel)".

```markdown
## Historia
Como <rol> quiero <acción> para <beneficio>.

## Contexto
<por qué ahora; enlace a PLAN.md §x; issues relacionados #n>

## Criterios de aceptación
1. Dado <contexto con datos concretos>
   cuando <acción>
   entonces <resultado observable>
2. Dado <caso negativo: entrada inválida, sin permiso, otra tienda/tenant>
   cuando <acción>
   entonces <error esperado con código/estado>

## Ejemplos de datos
| entrada | resultado esperado |
|---|---|

## Fuera de alcance
- <...>

## Notas para la fábrica
- Áreas: <apps/paquetes>
- Riesgo: normal | critico (<ruta de riesgo del perfil>)
- Recursos compartidos: ninguno | schema | contract
- Dependencias: <#n que debe ir antes>
- Preguntas abiertas para el dueño: <ninguna | lista numerada con opciones y recomendación>
```

Etiquetas al crear: `factory:draft` + riesgo/recursos. El dueño la pasa a `factory:ready`.
