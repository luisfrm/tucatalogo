# Plantilla de encargo (orquestador → dev)

Copia, rellena TODO y pásalo completo como prompt del subagente. Guárdalo también en `.factory/state/dispatch/<tarea>.md`.

```markdown
# #<issue> <título>. Resultado primero, sin narración. Sin subagentes. Contradice premisas falsas; separa VERIFICADO de INFERIDO.

Issue: #<n> (<url>)   Tipo: feature | fix | schema | contract   Riesgo: normal | critico
Tarea: <número de issue o slug>   Agente: <agente> · <modelo>
Modo: directo | paralelo   Ruta: <carpeta principal | ruta absoluta del worktree>
Entrega: por-tarea (tu PR, cuando te lo pida) | una-pr (sin PR tuya) | sin-pr   Rama destino: <rama>
Rama: <feat/n-slug> (ya creada)   Base: <origin/develop @ sha> (o <rama-dependencia @ sha> porque <motivo>)
Paso 0: (paralelo) mueve tu sesión a la ruta; (los dos) comprueba `pwd` y `git branch --show-current`.

## Objetivo
<una o dos frases>

## Criterios de aceptación (cada uno con un test)
1. Dado <contexto con datos>, cuando <acción>, entonces <resultado>.
2. ...

## Alcance
- Archivos/carpetas esperados: <...>   (del mapa de `explore`, con una línea de por qué)
- Fuera de alcance: <...>
- Contratos de los que dependes: <packages/types/... @ sha>

## Comandos (del perfil)
- Instalar: <...>   Lint: <...>   Typecheck: <...>   Tests dirigidos: <...>
- Comprobaciones pesadas (scripts con guardia): suite <...>, migraciones locales <...>, e2e <...>
  - Directo: ejecútalas antes de terminar.   Paralelo: no; las ejecuta el integrador.
- Servicios locales: <docker: disponible | docker: NO disponible → no ejecutes <comandos o tests>; no intentes arrancarlo | no aplica>

## Docs a actualizar
<README de la app, docs/env.md sección X, runbook... o "ninguna">

## Lee primero
<PLAN.md §x, AGENTS.md de apps/x, issue #m relacionado>

## Entrega
Push de tu rama. Tu último mensaje: informe con `plantilla-informe.md`.
```
