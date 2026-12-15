# Plantilla de informe (dev / integrator → orquestador)

Tu último mensaje, completo, con este formato. Máximo ~30 líneas.

## Dev

```markdown
## #<issue> (<agente>) ronda <n>
Resultado: DONE | PARTIAL | BLOCKED
Rama / head: <rama> @ <sha>   (base: <sha>)
Rojo: <test> falló con <mensaje>    Verde: <comando> -> <N> tests, 0 fallos
Cambiado: <archivo, uno por línea>
Comandos ejecutados: <comando exacto + conteos>
Docs actualizadas: <archivos o "ninguna">
Comprobaciones pesadas: suite <N/F> · migraciones locales <ok/n.a.> · e2e <N/F>   (paralelo: "bloqueadas por la guardia, pendientes del integrador")
E2E escritos sin ejecutar: <specs o "ninguno">
Riesgos: <...>
VERIFICADO: <...>
INFERIDO / sin verificar: <...>
Bloqueo / pregunta (si BLOCKED): <una pregunta concreta, con opciones si las hay>
```

## Integrator

```markdown
## Integración <integration/fecha>
Resultado: VERDE | BLOCKED (conflicto | suite | e2e | entorno)
Base: <origin/develop @ sha>
Ramas unidas (en orden): <rama @ sha>, ...
Instalación: <comando> -> ok/error
Migraciones locales: <comando> -> <n aplicadas>
Suite completa: <comando> -> <N tests, F fallos>
E2E: <comando> -> <N specs, F fallos>
Push: integration/<fecha> @ <sha> | no empujado
Fallo (si lo hay): <comando, test, salida relevante sin secretos, commit sospechoso, causa probable>
```
