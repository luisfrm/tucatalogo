# Memoria del proyecto (Engram)

Engram es la memoria que sobrevive entre sesiones, entre agentes y entre PCs. Las herramientas son `mem_*` del servidor MCP `engram`. El proyecto lo fija `.engram/config.json`; los worktrees comparten memoria con la carpeta principal.

## Para qué SÍ sirve
Conocimiento duradero, verificado y caro de reconstruir:
- decisiones con su porqué (sobre todo las del dueño),
- causas raíz no obvias de bugs,
- restricciones reales del entorno o de una librería (gotchas),
- convenciones que no están escritas en `AGENTS.md`,
- configuración que costó encontrar.

## Para qué NO sirve
- Progreso de tareas o estado de sesiones: eso va en el informe y en `.factory/state/`.
- Lo que ya está en el código, en git, en un issue, en `PLAN.md` o en un `AGENTS.md`: se vuelve a leer de ahí.
- Suposiciones sin verificar, volcados de logs o de código.
- Secretos, tokens, contraseñas, emails, IPs, datos de clientes o IDs reales. Nunca.

Si algo se repite tanto que debería ser una regla, no lo guardes en Engram: propónselo al dueño para `AGENTS.md`.

## Cómo buscar (antes de empezar una tarea)
1. `mem_context` para lo reciente del proyecto.
2. `mem_search` con 2–4 palabras clave del área (p. ej. "otp reenvío", "r2 borrado", "tema oklch").
3. `mem_get_observation` para leer completo lo que parezca relevante (la búsqueda devuelve recortes).

## Cómo guardar (`mem_save`)
1. Busca primero con `mem_search`. Si ya existe ese tema, actualízalo (`mem_update` por ID o el mismo `topic_key`) en vez de crear otro. Si la búsqueda es dudosa, no sobrescribas ni dupliques: no guardes.
2. Campos:
   - `title`: "Verbo + qué", corto y buscable. Ej.: "Explica por qué R2 se borra antes que D1".
   - `type`: `decision` | `architecture` | `bugfix` | `pattern` | `config` | `discovery`.
   - `topic_key`: estable para temas que evolucionan. Formato `<área>/<tema>`, p. ej. `api/rate-limit`, `web/theme-injector`, `db/migraciones`.
   - `content`: **Qué** / **Por qué** / **Dónde** (archivos, endpoints) / **Aprendido**.
3. Agrupa conclusiones relacionadas en una sola memoria; no guardes cada paso.
4. Guarda al terminar algo verificado, no a mitad.

## Cierre y compactación
- Al cerrar una tarea con descubrimientos importantes o al pasarla a otro: `mem_session_summary` con Objetivo / Instrucciones / Descubrimientos / Hecho / Siguiente / Archivos relevantes. Una tarea normal sin novedades no necesita resumen.
- Si tu contexto se compactó: primero `mem_session_summary` con lo que recuerdas, después `mem_context`, después sigue.
- Las operaciones de memoria van antes de tu mensaje final. Si fallan, termina igual y dilo en el informe.

## Quién la usa y cómo

| Agente | Busca | Guarda |
|---|---|---|
| `orchestrator` | `mem_context` al empezar cada sesión | Solo decisiones que el dueño toma de forma explícita o propuestas que acepta (`decision`); nunca deducidas de un comentario. Resumen al cerrar una entrega |
| `po` | Decisiones de producto previas antes de escribir un issue | Cada decisión de producto del dueño (`decision`, `topic_key` `producto/<tema>`) |
| `dev` / `dev-pro` | Al empezar la tarea, por el área que toca | Causas raíz, gotchas, convenciones descubiertas (`bugfix`, `discovery`, `pattern`) |
| `integrator` | Antes de investigar un fallo de suite o e2e | Fallos de entorno o tests inestables y su causa (`config`, `discovery`) |
| `reviewer` | **No la usa** (revisión independiente) | Nada |

## Entre PCs
La memoria vive en la base local de cada PC. El dueño la exporta con `engram sync` (a `.engram/chunks/`, versionado) y la importa en otra PC con `engram sync --import`. Los agentes no hacen `sync`.
