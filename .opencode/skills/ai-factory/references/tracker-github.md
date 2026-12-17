# Tracker: GitHub Issues + PRs (con `gh`)

Issues: solo el PO (crear y redactar) y el orquestador (etiquetas, comentarios). PRs: cada dev crea la suya cuando el orquestador se lo pide; el orquestador crea las de entrega `una-pr`. Revisor y devs pueden leer issues y PRs. El integrador no usa `gh`.

## Etiquetas

| Etiqueta | Significado |
|---|---|
| `factory:draft` | Historia propuesta por el PO; espera aprobación del dueño |
| `factory:ready` | Aprobada por el dueño; se puede encargar |
| `factory:in-progress` | Hay un dev trabajando |
| `factory:in-review` | En revisión |
| `factory:reviewed` | Revisión APTO; pendiente de integrar |
| `factory:pr-open` | En una PR esperando merge del dueño |
| `complejidad:baja` · `complejidad:media` · `complejidad:alta` | Nivel según `.factory/reparto.md`; lo pone el PO y lo corrige el orquestador al planificar |
| `factory:comparacion` | El issue "Comparaciones de agentes", donde se registran los resultados de `/versus` |
| `factory:blocked` | Espera decisión del dueño |
| `risk:critical` | Revisión ciega doble obligatoria |
| `schema` | Cambia migraciones; una a la vez |
| `contract` | Cambia el contrato compartido (tipos/schemas) |

Antes de cambiar una etiqueta comprueba git y CI: el tracker no es la fuente de verdad.

## Comandos

```bash
gh issue list --label factory:ready --json number,title,labels
gh issue view 12 --json number,title,body,labels,comments
gh issue edit 12 --add-label factory:in-progress --remove-label factory:ready
gh issue comment 12 --body "Encargado a dev · rama feat/12-logo · worktree <ruta>"
gh pr create --base develop --head feat/12-logo --title "feat(web): subir logo de la tienda (#12)" --body-file .factory/state/pr-entrega-logo.md
gh pr view 34 --json state,mergedAt,url
gh pr checks 34
```

## Issues y PRs: plantillas

- Issues (PO): `plantilla-issue.md`. Tipos: Requerimiento, Bug, Seguimiento y Épica.
- PRs (orquestador): `plantilla-pr.md`. Rama `<tipo>/<issue>-<slug>` y título `<tipo>(<ámbito>): <descripción> (#<issue>)`.
- Sin atribución a IA.

## Si más adelante pasas a Jira

Cambia este archivo por uno equivalente con las transiciones de Jira y añade el MCP de Atlassian solo al orquestador (`"action": "atlassian_*"` en sus permisos). El resto de la fábrica no cambia. Para centralizar varios repos sin Jira, un GitHub Project puede agrupar issues de varios repositorios.
