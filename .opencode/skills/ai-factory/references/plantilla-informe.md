# Plantilla de informe (dev / integrator → orquestador)

Tu último mensaje, completo, con este formato. Máximo ~30 líneas.

## Dev

```markdown
## #<issue> (<agente>) ronda <n>
Resultado: DONE | PARTIAL | BLOCKED
Rama / head: <rama> @ <sha>   (base: <sha>)
Tests en base (antes del cambio): <comando> -> <N> pasan   Lint en base: <n avisos>
Rojo: <test> falló con <mensaje>    Verde: <comando> -> <N> tests, 0 fallos   Lint ahora: <n avisos>
Tests nuevos: <ruta del test>: <casos>
Cambiado: <archivo, uno por línea>
Comandos ejecutados: <comando exacto + conteos>
Docs actualizadas: <archivos o "ninguna">
Comprobaciones pesadas: suite <N/F> · migraciones locales <ok/n.a.> · e2e <N/F>   (paralelo: "bloqueadas por la guardia, pendientes del integrador")
E2E escritos sin ejecutar: <specs o "ninguno">
Sin ejecutar por servicios: <servicio: qué no se ejecutó (p. ej. "docker: tests de integración de api-worker") | ninguno>
Riesgos: <...>
VERIFICADO: <...>
INFERIDO / sin verificar: <...>
Bloqueo / pregunta (si BLOCKED): <una pregunta concreta, con opciones si las hay>
PR (si te pidieron crearla): <url> · base <rama>
```

## Integrator

```markdown
## Integrador — modo verificar | unir
Resultado: VERDE | BLOCKED (conflicto | suite | e2e | entorno)
Base: <origin/rama destino @ sha>

### Modo verificar (una línea por rama)
| Rama @ sha | Instalación | Migraciones locales | Suite (N/F) | E2E (N/F) |
|---|---|---|---|---|

### Modo unir
Rama de entrega: <nombre> @ <sha> | no empujada
Ramas unidas (en orden): <rama @ sha>, ...
Instalación: ok/error · Migraciones locales: <n> · Suite: <N/F> · E2E: <N/F>

Sin ejecutar por servicios: <servicio: qué no se ejecutó | ninguno>

Fallo (si lo hay): <comando, test, salida relevante sin secretos, rama o commit sospechoso, causa probable>
```
