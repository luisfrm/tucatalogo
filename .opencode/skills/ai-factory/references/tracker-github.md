# Tracker: GitHub Issues + PRs (con `gh`)

Solo el orquestador y el PO usan `gh` (el PO, solo issues). Los devs, el revisor y el integrador lo tienen bloqueado.

## Etiquetas

| Etiqueta | Significado |
|---|---|
| `factory:draft` | Historia propuesta por el PO; espera aprobación del dueño |
| `factory:ready` | Aprobada por el dueño; se puede encargar |
| `factory:in-progress` | Hay un dev trabajando |
| `factory:in-review` | En revisión |
| `factory:reviewed` | Revisión APTO; pendiente de integrar |
| `factory:pr-open` | En una PR esperando merge del dueño |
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
gh pr create --base develop --head integration/2026-12-15 --title "..." --body-file <archivo>
gh pr view 34 --json state,mergedAt,url
gh pr checks 34
```

## Cuerpo de la PR

Modo directo: título = el del issue, una fila en la tabla. Modo paralelo:

```markdown
## Integración <fecha>

Closes #12
Closes #15

| Issue | Rama @ sha | Revisión | Tests |
|---|---|---|---|
| #12 | feat/12-logo @ abc123 | APTO (2 revisores) | 14 nuevos |

- Suite completa: <N> tests, 0 fallos
- E2E: <N> specs, 0 fallos
- Migraciones incluidas: <lista o "ninguna">
- Riesgos / para revisar a mano: <...>
```

Sin atribución a IA. Una PR por integración o por feature completa.

## Si más adelante pasas a Jira

Cambia este archivo por uno equivalente con las transiciones de Jira y añade el MCP de Atlassian solo al orquestador (`"action": "atlassian_*"` en sus permisos). El resto de la fábrica no cambia. Para centralizar varios repos sin Jira, un GitHub Project puede agrupar issues de varios repositorios.
