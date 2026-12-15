# Plantilla de revisión (reviewer → orquestador)

```markdown
## Revisión #<issue> ronda <n> — <rama> @ <sha>
Veredicto: APTO | NO APTO
Base: <rama_base> · merge-base <sha> · ¿por detrás de la base?: sí/no (<n commits>)

### Criterios de aceptación
1. <criterio> — cumple | no cumple | no verificable — <evidencia: test o archivo:línea>

### Hallazgos
| # | Severidad | archivo:línea | Qué falla (escenario concreto) | Corrección sugerida | VERIFICADO/INFERIDO |
|---|---|---|---|---|---|

### Comandos ejecutados
<comando -> resultado>

### Notas
<intención encontrada en commits, cosas que parecen bug pero son deliberadas, etc.>
```

Severidad:
- `bloqueante`: rompe un criterio, fuga entre tenants/tiendas, secreto expuesto, fallback silencioso, 500 por entrada inválida, migración no prevista.
- `alto`: falta el test de un criterio, caso negativo sin cubrir, doc desactualizada de un comando o variable.
- `medio` / `bajo`: lo demás que viole una regla del repo. El estilo sin regla no es hallazgo.
