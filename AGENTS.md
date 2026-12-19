# TuCatálogo – Contexto del proyecto (MVP / Fase 1)

SaaS multitienda de catálogos (zapatos, maquillaje, sandalias). Una cuenta = una tienda.
Cada tienda vive en `slug.tucatalogo.live`, con panel en `/panel-admin` y pedido por WhatsApp.

**Fuente de verdad:** `PLAN.md` (v1.1). Si este archivo o cualquier `AGENTS.md` choca con `PLAN.md`, gana `PLAN.md`. Los requerimientos v1.0 (`Requerimientos MVP – Plataforma de Catálogos.md`) son baseline: no se reescriben.

Cada app y paquete tiene su propio `AGENTS.md` con sus reglas; opencode lo carga cuando un agente trabaja en esa carpeta. Aquí solo van las reglas que afectan a todo el repo.

## Superficies y hosts

| App | Prod | Rol |
| --- | --- | --- |
| `apps/commercial` | `tucatalogo.live` | Landing + registro multipaso |
| `apps/console` | `console.tucatalogo.live` | Backoffice SaaS: tiendas, suspensión, borrado, audit |
| `apps/web` | `*.tucatalogo.live` | Storefront **y** `/panel-admin` (panel del dueño) |
| `apps/api` | sin ruta pública | Hono; solo service binding |

- **No existe `apps/panel`**: el panel del dueño son rutas de `apps/web`.
- **Un solo dominio: `tucatalogo.live`.** El apex es commercial. `console` y `bucket` (R2) son hosts exactos de la misma zona y ganan al wildcard. `*.tucatalogo.live` cubre solo las tiendas. `www` → Redirect Rule 301 al apex (no es un worker).
- R2: `bucket.tucatalogo.live`, host único. Regresión obligatoria: `curl -sSI https://bucket.tucatalogo.live/` debe responder el 404 `text/plain` de R2; si responde HTML del storefront es un bug de routing.
- Dev: `*-dev.workers.dev` + `?siteId`, sin wildcard.

## Stack

Monorepo **pnpm** · **Cloudflare Workers** (`wrangler.jsonc` por app con `env.dev` / `env.prod`; local = `wrangler dev`) · **Hono** · **D1 + Drizzle** (migraciones versionadas) · **R2** · **React Router v8 framework mode** · **better-auth** · **Resend** · **Zod** en `packages/types` · **Radix + CVA + Tailwind v4**.

## Estructura

```
apps/api             Hono. ÚNICO con acceso a D1 y R2
apps/commercial      landing + registro
apps/console         backoffice SaaS
apps/web             storefront + /panel-admin
packages/db          esquema Drizzle + migraciones + seeds
packages/types       schemas Zod y tipos
packages/shared      código usado por 2+ apps
packages/api-client  Hono RPC + adapter + funciones de dominio
packages/themes      tokens, fuentes, metadata, motor OKLCH
packages/ui          componentes globales
packages/config      tsconfig, eslint, tailwind
```

## Reglas no negociables (todo el repo)

1. commercial, console y web hablan con api **solo por service binding** (uno por entorno). La api no tiene ruta pública ni se consume por URL ni con tokens de servicio. Sin CORS abierto.
2. El `storeId` sale siempre de la sesión o del slug resuelto en servidor. Nunca de un parámetro del cliente (body, query, header). `?siteId` solo en dev/local (storefront y `/panel-admin`) como resolución de host: no es un `storeId` de confianza, no da permisos, en `/panel-admin` la sesión debe pertenecer a un miembro activo (`store_members`) de esa tienda, y en prod se rechaza con 400 + log.
3. El navegador **nunca** llama al API: loaders/actions y resource routes same-origin vía `packages/api-client`. Sin TanStack Query.
4. **Dos reinos de auth** separados: `store` (miembros de tienda: `owner`, `editor`, `reader` vía `store_members`) y `console` (admins). El guard `requireStoreSession` relee la membresía fresca en cada petición y aplica la matriz de `packages/shared` (`403 STORE_MISMATCH` / `403 ROLE_FORBIDDEN`). Detalle en `apps/api/AGENTS.md` y [`docs/adr/0005-roles-por-tienda.md`](./docs/adr/0005-roles-por-tienda.md).
5. Una cuenta (`store_users.id`) = una tienda (`store_users.store_id` + `UNIQUE(store_id, email)`, `store.owner_id` único como dueño/creador + `UNIQUE(store_members.user_id)`; roles e invitaciones en E03 sin traspaso hasta V2). El mismo correo puede registrarse o ser invitado en varias tiendas como cuentas independientes con contraseña, rol y sesión propios (E05, ver [`PLAN.md`](./PLAN.md) y [`docs/adr/0006-correo-agnostico-entre-tiendas.md`](./docs/adr/0006-correo-agnostico-entre-tiendas.md)). Suspender ≠ eliminar.
6. `store.status` = `pending|active|suspended` + `suspendedBy` (`owner|admin`) + `suspendedReason`. **Sin `isActive`**. El MVP crea `active`; `pending` existe en el enum pero ningún flujo lo produce. El owner solo reactiva si `suspendedBy = owner`; el console reactiva siempre.
7. Suspender = 404 público (sin distinguir el motivo) y `/panel-admin` sigue accesible con banner (`editor` y `reader` entran sin acciones de estado). Eliminar = hard delete (D1 + R2 + `store_invitations` + `store_members` + sesiones, cuentas, verificaciones exactas y `store_users` de todos los miembros) + cuarentena del slug 90 días + `audit_log`.
8. Código compartido: 2+ usos en una app → `apps/<app>/src/{constants,libs}`; 2+ apps → `packages/shared`.
9. Zod de `packages/types` en entrada y salida. Entrada inválida = 4xx; fallo de infraestructura o datos corruptos = 5xx; **nunca 500 por validación**.
10. **Sin fallbacks silenciosos**: falta de env, binding o config → 500/503 + log. Tema o moneda inválidos → 400 al escribir, 500 + log al leer. Sin placeholders, sin valores por defecto que oculten el fallo, sin hosts alternativos.
11. Precios en unidad mínima (entero ≥ 0) con la moneda de la tienda: USD, EUR, COP, VES, ARS. El producto no guarda moneda.
12. Logs con `requestId`. Nunca contraseñas, OTP, tokens, cookies, email ni IP en claro. Secretos nunca en el repo ni en `wrangler.jsonc`.
13. Slugs reservados: `www, api, panel, admin, console, app, mail, static, media, assets, cdn, commercial, tucatalogo, console-tucatalogo, tucatalogo-bucket`.
14. Interfaz y correos **solo en español**. Código, nombres y commits en inglés.
15. Fuera del MVP (van al backlog de Fase 2, aunque parezcan baratos): Stripe/tiers, límites de seats por plan (V1), traspaso de propiedad (V2), variantes, stock, opciones de entrega y checkout configurable (el carrito client-side con pedido por WhatsApp y reconciliación al abrir la hoja sí forma parte del MVP), Cloudflare Images, dominios propios, analítica, i18n, impersonación, gestión de admins, Workers Rate Limiting binding. (Las cuentas independientes por tienda con el mismo correo ya forman parte del MVP en E05.)

## Entornos e infraestructura

- Un `wrangler.jsonc` por app con `env.dev` y `env.prod`: D1, R2, service bindings y variables por entorno. Versiones fijadas, nada de `latest`.
- Local: api en el puerto `9797`; `packages/api-client` apunta a `API_INTERNAL_URL` (`http://127.0.0.1:9797`).
- **`MEDIA_BASE_URL` es la única variable de media**: prod `https://bucket.tucatalogo.live`, local `http://127.0.0.1:9797/media`, dev un único valor explícito. Sin `cdn.` ni host alternativo.
- CI/CD prod-only: `ci.yml` (PR/push) y `deploy-prod.yml` (cada push a la rama de producción y `workflow_dispatch`, sin Environments ni aprobaciones). Migraciones antes del deploy; orden api → web/commercial/console; smoke en `/health` de cada frontend. La api se valida con `wrangler deployments status` + D1 remoto, nunca con `curl`.
- Si falta un binding o una variable, la app responde 503 + log.

## Peticiones, navegación y feedback

Contrato completo y decisiones en [`docs/adr/0004-request-navigation-contract.md`](./docs/adr/0004-request-navigation-contract.md); `PLAN.md` sigue siendo la fuente de verdad de producto y arquitectura (server-first, el navegador nunca llama al API). Reglas operativas:

- Peticiones al API solo en servidor vía `packages/api-client`: `createServerApi(runtime)` (`request()`/`json<T>()`, `forwardRequestHeaders` con allowlist sin `host`, `ApiResponseError(path, status, code)`) y mutaciones con `sendMutation<T>(runtime, request, path, method, input, parse)` / `MutationResult<T>`. Binding/transporte ausente → 503 + log sin `fetch`; salida validada con Zod de `packages/types` (una salida 2xx inválida lanza).
- Envelope de error anidado `{error:{code,message,reason,details,requestId}}`; la UI resuelve copy en español por `code`/`reason` desde el mapa único de `packages/shared` (`src/libs/error-copy.ts`: `resolveErrorCopy({app,...})`, `resolveSuccessCopy`, `resolveFieldErrors`, `resolveSlugCheckCopy`), nunca pinta `error.message` crudo, y pinta `fieldErrors` por campo. Web, console y commercial no mantienen mapas locales; un `code`/`reason` nuevo se da de alta solo en `packages/shared`. En console, los fallos `INTERNAL`/`VALIDATION_ERROR` con mensaje específico por ruta de la API se resuelven con el copy canónico del `code` (la UI ignora `error.message`; para otro texto hace falta un `code`/`reason` estable con entrada en el mapa).
- Destinos de navegación con `panelHref`/`storeHref`/`catalogHref` fijos o `documentPath`/`documentUrl` de `packages/shared` (quitan `.data` final y `_routes`); nunca desde `request.url`.
- Actions del panel: `{ok:true,...}`/`{ok:false,code,fieldErrors?}` o `throw redirect(ruta canónica)`. Las mutaciones que no navegan usan `useFetcher`/`fetcher.Form` + revalidación + aviso único con toast de Sonner (`useMutationFeedback`/`useLatestPanelFeedback` y un solo `<Toaster />` del panel, `PanelToaster`, SSR-safe, con tokens del panel) sin `?ok=`; las que navegan usan redirect canónico. `PanelFlash` (`?ok=`) y la validación inline (`PanelAlert`/`fieldErrors`) se quedan inline; los errores con `fieldErrors` no disparan toast si la pantalla los pinta inline (`fieldErrorsPainted: false` cuando no los pinta), y `product-form`/`settings-form` suprimen el toast cuando hay `showInlineError`.
- ErrorBoundary común (`RouteErrorView`) con copy fijo 404/503/genérico; diagnóstico (status/path/name/message/stack/requestId) solo en logs; 404 sin log.
- Patrones prohibidos en `apps/*` (guard `apps/web/test/navigation-hygiene.test.ts`): `new URL(request.url)` fuera del helper normalizador; `new Response(` con `location` manual; `.data` literal en código de app (helpers en `packages/shared`); `fetch(` en módulos de `apps/web/app` o componentes/rutas TSX de cualquier app; `window.location`. Excepción legítima: `fetch` externo de librerías servidor del API (Resend/Turnstile) no es componente y queda fuera del guard.
- Tests de actions de `apps/*`: usar `actionRequest(url, init)` de `@tucatalogo/shared/testing` (fabrica `Request` POST `.data?_routes=...`); ningún action test con URL limpia.

## Calidad

- Antes de terminar una tarea: lint, typecheck y tests del área en verde (comandos en `.factory/profile.md`).
- Commits pequeños (Conventional Commits). Todo cambio de esquema lleva migración y es compatible hacia atrás.
- Quien implementa actualiza la documentación de lo que cambia (README de la app, `docs/env.md`, `docs/runbook.md`, `docs/deploy.md`, ADR) en el mismo commit. No dupliques `PLAN.md`: enlázalo.
- Criterio de parada: 13 criterios del baseline + 4 de console (14–17) + no-fallback (18), §15 de `PLAN.md`.
- Una tarea no está terminada si deja un fallback silencioso, un 500 por entrada inválida o una tienda accesible desde otra.

<!-- ai-factory:start -->
## AI Factory

Este repositorio trabaja con la AI Factory (agentes `po`, `orchestrator`, `dev`, `dev-pro`, `reviewer`, `integrator`; skill `ai-factory`).

- Cómo funciona y cómo instalarla en otra PC: `.factory/README.md`.
- Comandos, ramas, rutas de riesgo y recursos compartidos: `.factory/profile.md`. No inventes comandos que no estén ahí o en `package.json`.
- Los agentes (`.opencode/agents/`) son genéricos: las reglas del proyecto van en este archivo y en los `AGENTS.md` de cada carpeta.
- Todos los agentes trabajan desde la raíz del repo (o de su worktree) y pueden tocar cualquier app o paquete que pida su tarea.
- Lo pesado (suite completa, migraciones aplicadas, e2e) solo con los scripts del perfil, que fallan dentro de un worktree.
- Nadie hace merge salvo el dueño. Nadie empuja a ramas protegidas. Nadie lee secretos (`.env*`, `.dev.vars*`, claves).

### Memoria (Engram)
- Al empezar una tarea: `mem_context` y `mem_search` por el área. Al terminar: guarda solo lo duradero y verificado (decisiones con su porqué, causas raíz, gotchas, convenciones no escritas).
- Busca antes de guardar y actualiza el mismo tema (`topic_key` `<área>/<tema>`) en vez de duplicar.
- Nunca: progreso de tareas, lo que ya está en código/git/issues/PLAN/AGENTS, suposiciones, secretos ni datos reales.
- El `reviewer` no usa la memoria. Detalle completo: `.opencode/skills/ai-factory/references/memoria-engram.md`.
<!-- ai-factory:end -->