# Memoria (Engram)

El proyecto en Engram lo fija `.engram/config.json` (`project_name`). Los worktrees comparten proyecto con el checkout principal.

## Guarda (`mem_save`), sin que te lo pidan, después de
- una decisión (tipo `decision`), una convención (`pattern`), un bug corregido con su causa raíz (`bugfix`), un descubrimiento no obvio (`discovery`), un cambio de configuración (`config`), una preferencia del dueño (`preference`).
- Formato: título "Verbo + qué"; contenido Qué / Por qué / Dónde / Aprendido. Usa un `topic_key` estable para temas que evolucionan.

## Busca antes de empezar
`mem_context`, luego `mem_search`, luego `mem_get_observation` para el texto completo (los resultados de búsqueda vienen recortados).

## Al cerrar una tarea o tras una compactación
`mem_session_summary` con Objetivo / Descubrimientos / Hecho / Siguiente / Archivos relevantes.

## Entre PCs
La memoria vive en la base local de cada PC. El dueño la exporta con `engram sync` (a `.engram/chunks/`, versionado) y la importa en otra PC con `engram sync --import`. Los agentes no hacen `sync`.

## Nunca
Secretos, tokens, contraseñas, datos de clientes, IDs reales. El revisor no consulta Engram (revisión ciega).
