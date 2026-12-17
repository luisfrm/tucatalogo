# ADR 0004 — Contrato único de peticiones, navegación y feedback (#20)

- **Fecha:** 2026-12-16
- **Estado:** aceptado
- **Contexto:** hotfix del bug de redirects `.data` en `/panel-admin` y contrato
  reusable para loaders/actions/feedback. Respeta `PLAN.md` (server-first: el
  navegador nunca llama al API) y `AGENTS.md`.

## Contexto

En React Router v8 framework mode (single fetch), los submit de `<Form>` y
`useFetcher` van a `<ruta>.data?_routes=...`. Construir un `Location` o un
enlace de navegación desde `new URL(request.url).pathname` arrastra `.data` (y
`_routes`), rompiendo el panel. Además había varios patrones duplicados:
normalizadores de `.data` en el worker, `new Response` manual con `Location`,
errores de action con `error.message` crudo del API, feedback distinto por
pantalla y tests de action con URLs limpias que no veían esas requests.

## Decisión

1. **Normalización de documento (`packages/shared`)**
   - `documentPath`/`documentUrl`/`documentPathname`/`normalizeDocumentPathname`
     en `packages/shared/src/libs/document-path.ts`: quitan el sufijo `.data` del
     final del pathname y el parámetro `_routes` de la query, conservando el
     resto de query/hash. Son client-safe (sin imports de servidor).
   - `apps/web/workers/app.ts` y `isPanelAdminPath` usan el helper compartido; no
     hay normalizador duplicado.
   - `apps/web/app/lib/urls.ts` (`legacyProductsRedirect`, `storefrontOrigin`),
     `root.tsx`, `runtime.server.ts`, `panel.server.ts` (`loginRedirect`) y las
     rutas usan `documentUrl`/`documentPath`; `withFlash` también es seguro
     frente a `.data`/`_routes`.

2. **Navegación y redirects (`apps/web`)**
   - Los destinos se construyen con `panelHref`/`storeHref`/`catalogHref` fijos,
     nunca desde `request.url` ni `new URL(request.url)`.
   - `safePanelRedirect` y `sanitizeRedirectTarget` validan rutas internas
     (rechazan `//`, esquemas externos, backslashes, controles, `..`, `.data`,
     `_routes`, y fuera de `/panel-admin` según el caso).
   - `redirectTo`/`redirectWithCookies` usan `redirect()` de React Router y
     conservan `Set-Cookie`; no se construye `new Response` con `location` a
     mano. `redirectWithCookies` se usa en login/logout; `mode.ts` usa
     `redirect(target, { status: 303, headers: { "set-cookie": ... } })`.
   - El storefront conserva `shouldRevalidate` del catálogo; los fetchers del
     panel no lo alteran.

3. **Motor de transporte (`packages/api-client`)**
   - `createServerApi(runtime)` devuelve `request(path, init)` (Response cruda) y
     `json<T>(path, init?, parse?)` (parsea JSON y lanza `ApiResponseError` en
     non-2xx). El runtime admite service binding `API`, `API_INTERNAL_URL` local,
     o un transporte/cliente existente para envolver dominio.
   - Base interna `http://api.internal`; binding ausente o transporte no
     configurado → 503 + log (`api.missing_transport`), sin intentar `fetch` ni
     fallback a URL pública.
   - `forwardRequestHeaders(request)` copia solo `accept`, `authorization`,
     `content-type`, `cookie`, `origin`, `referer`, `x-requested-with`; **nunca
     `host`**. Con body JSON se fuerza `content-type: application/json` (aunque
     el formulario mande `application/x-www-form-urlencoded`); GET/HEAD sin body
     no mandan `content-type` ni body; `FormData` sigue por multipart sin forzar
     JSON.
   - `ApiResponseError(path, status, code, options?)` extiende `ApiClientError`
     para conservar `instanceof`, `status`, `code`, `reason`, `details`,
     `requestId`; `parseApiErrorBody` lee el envelope anidado
     `{error:{code,message,reason,details,requestId}}` sin leer el body dos veces
     y mapea `details` a `fieldErrors` (`Record<string,string>`, primer mensaje
     por campo). `code` en el envelope es el contrato estable del API.
   - `json<T>()` sin `parse` conserva la firma genérica por compatibilidad; el
     dominio siempre pasa un schema Zod de `packages/types` (`parse`) para
     validar la salida en runtime. Una salida 2xx inválida lanza, nunca devuelve
     `undefined` ni un valor degradado.

4. **Mutaciones y dominio (`packages/api-client`)**
   - `MutationResult<T>` = `{ok:true,data:T} | {ok:false,status,code,body,fieldErrors?,reason?,requestId?}`.
   - `sendMutation<T>(runtime, request, path, method, input, parse)` serializa el
     input JSON, reenvía las cabeceras allowlist (más contexto `storeSlug`/
     `clientIp` del runtime si aplica), ejecuta `parse` Zod solo en éxito (lanza
     si la salida es inválida) y en cualquier non-2xx devuelve fallo tipado con
     `code` leído del envelope y `fieldErrors` mapeado; JSON inválido en error →
     `code:null`, `body:null`. Un 5xx sin `code` no se convierte en éxito ni se
     silencia; un fallo de transporte (sin binding/fetch) lanza 503 tras
     registrar log.
   - Todas las funciones de dominio actuales se migraron/envolvieron al motor y
     validan su salida con schemas Zod; las subidas multipart (`FormData`)
     siguen usando el mismo transporte sin JSON. El cliente Hono RPC y los
     helpers legacy `readApiJson`/`readApiVoid` se conservan por compatibilidad.

5. **Contrato de actions y feedback del panel (`apps/web`)**
   - Actions que no navegan devuelven `data({ok:true, intent?, code?, ...})` o
     `data({ok:false, intent?, code, reason?, status?, fieldErrors?}, {status})`.
     Actions que navegan lanzan/retornan `redirect` a una ruta canónica
     (`panelHref`), por ejemplo borrar producto/tienda → lista/eliminada, reset →
     login. El alta de producto no navega (#38): responde
     `{ok:true, intent:"product-create", code:"product-created"}`, el formulario
     se queda en `/panel-admin/productos/nuevo`, muestra el toast y se limpia;
     si falla una imagen tras crear el producto devuelve `ok:false` con
     `createdProductHref`. El `?ok=` queda reservado a redirects navegantes; las
     mutaciones con fetcher no ensucian la URL.
   - Mutaciones que no navegan usan `useFetcher`/`fetcher.Form` (o
     `fetcher.submit` para multipart) y revalidación automática. El aviso único
     por respuesta usa `useMutationFeedback`/`useLatestPanelFeedback` y un toast
     de Sonner (`PanelToaster`, un solo `<Toaster />` montado en `PanelShell`,
     solo panel, SSR-safe con `useState(false)` + `useEffect`, tokens del panel,
     etiquetas en español, arriba-derecha, `z-[70]` sobre `Dialog` `z-50` y
     `NavigationProgress` `z-[60]`, `prefers-reduced-motion` y `pointer-events`
     normal). `panel-feedback.ts` expone la lógica pura `{tone,message,id}`:
     `toast.success`/`toast.error` se disparan una vez por identidad de
     respuesta con id estable por tono+texto (`visibleToasts={1}`, sin apilar);
     los errores con `fieldErrors` y `PanelFlash` (`?ok=`) se quedan inline sin
     toast cuando la pantalla pinta todos esos campos (`fieldErrorsPainted`,
     por defecto `true`; `false` en consumidores que no los pintan para no
     suprimir el toast), y `product-form`/`settings-form` suprimen el toast con
     `showInlineError`. El markup inline `role="status"|"alert"` de `PanelToast`
     desaparece de las rutas migradas: un único anuncio accesible por mutación
     es la región live de Sonner.
     `useLatestPanelFeedback(actionData, fetcherData)` elige la respuesta más
     reciente entre `<Form>` y fetcher para que un error no quede tapado por un
     éxito previo ni al revés. En remontajes con ambos datos presentes gana
     `actionData` si ambos cambiaron en el mismo render.
   - El copy de éxito/error se resuelve en un mapa único por `code`/`reason`
     en `packages/shared/src/libs/error-copy.ts` (consumido por web, console y
     commercial; `app/lib/panel-feedback.ts` conserva hooks, contrato y
     reexports). La UI nunca pinta `error.message` crudo del API ni
     `data.message` de éxito. El éxito sale solo del mapa o de un
     `successMessage` explícito de la pantalla. Los `fieldErrors` se muestran
     junto al campo correspondiente. En console, los fallos `INTERNAL` y
     `VALIDATION_ERROR` que la API envía con mensaje específico por ruta se
     resuelven con el copy canónico del `code` (`Error interno. Inténtalo de
     nuevo.` / `Revisa los datos del formulario.`): la UI ignora
     `error.message`; para un texto distinto hace falta un `code`/`reason`
     estable y su entrada en el mapa compartido.
   - Los fallos 4xx de validación/negocio se devuelven tipados para la UI; los
     5xx/transporte se registran con `requestId` y se muestran como fallo de
     infraestructura distinguible de la validación.

6. **ErrorBoundary común (`apps/web`)**
   - `RouteErrorView` + `resolveRouteErrorCopy`/`routeErrorStatus`/`logRouteError`
     (`app/lib/route-error.ts`) pintan copy fijo por status: 404, 503 y genérico.
   - La UI no renderiza `error.message`, `statusText`, `data.message`, stack ni
     detalles internos. El diagnóstico (status/path/name/message/stack/data/
     requestId) va solo a logs estructurados; el 404 no se registra y
     `logRouteError` deduplica el mismo error. El único camino de log es
     `useEffect` cliente (sin duplicar en SSR + hidratación). El root y el layout
     del panel usan la misma vista.

7. **Guardias y testing**
   - `apps/web/test/navigation-hygiene.test.ts` escanea el código fuente de
     `apps/web`, `apps/commercial`, `apps/console` y `apps/api/src` y falla si
     aparece: `new URL(request.url)`, `new Response(` con `location`, `.data`
     literal en código de app (los helpers normalizadores viven en
     `packages/shared`), `fetch(` en módulos de `apps/web/app` o
     componentes/rutas TSX, o `window.location`. Los tests quedan fuera del
     glob. `fetch(` externo de librerías servidor del API (Resend/Turnstile) no
     es componente y no está en el scope del guard.
   - El helper de tests `actionRequest(url, init)` vive en
     `@tucatalogo/shared/testing` (`packages/shared/src/testing/action-request.ts`):
     es un helper **solo de tests** (no lo importa código de producción) para
     fabricar `Request` POST con `.data` y `_routes`; todos los tests de actions
     de `apps/*` lo usan.

8. **Loading de navegación compartido (`#32`, `#60`)**
   - Lógica pura en `@tucatalogo/shared` (`src/libs/navigation-pending.ts`):
     `DEFAULT_NAVIGATION_DELAY_MS = 120`, `resolveNavigationFlags`,
     `scheduleNavigationPending`. Componentes y hook una sola vez en
     `@tucatalogo/ui`: `useNavigationPending`,
     `NavigationPendingProvider`/`useNavigationPendingState`/
     `useNavigationPendingView`, `NavigationProgress`,
     `RouteLoadingSkeleton` (`createSkeletonKindResolver`/`resolveSkeletonKind`)
     y `NavigationPendingContent`. `web`, `console` y `commercial` solo declaran
     su mapper de rutas en `app/lib/skeleton-routes.ts`; `packages/ui` no conoce
     rutas de apps y cae a `generic`. `react-router` es `peerDependency` de
     `packages/ui` porque el hook usa `useNavigation`/`useLocation`.
   - Solo hay feedback con `state === "loading"` y (sin `formMethod`, GET, o
     `isRouteChange`): quedan fuera `submitting`, el POST same-route con
     revalidación y `useFetcher` (mantienen el `Button loading`/toast de Sonner
     existentes); un POST con redirect a otra ruta sí cuenta como cross-route.
     `targetPathname` solo es válido si `isNavigating`.
   - Anti-flicker de 120 ms: una navegación que resuelve antes nunca pinta
     pending; no hay duración mínima de salida; el timer depende solo de
     `isNavigating`/`delayMs` (no se reinicia al cambiar de destino) y es
     SSR-safe (`useState(false)` + `useEffect`, sin `window`/`matchMedia`).
     Cuando una navegación acaba en ErrorBoundary el state vuelve a `idle` y el
     pending (barra y skeleton) se apaga sin quedar atascado.
   - El Layout de `root` de cada app ejecuta el hook una vez, monta
     `NavigationProgress` con `showPending` controlado y comparte el estado por
     `NavigationPendingProvider`; los shells no crean timers propios (sin prop
     `showPending`, `NavigationProgress` usa su instancia autocontenida).
   - `NavigationProgress`: fija arriba, `pointer-events-none`, `z-[60]` por
     encima de los overlays `z-50`, `role="progressbar"` sin `aria-live` (un
     solo anuncio accesible vía el skeleton), `data-state="loading"|"idle"`,
     `aria-hidden` en idle, shimmer con tokens semánticos
     (`animate-navigation-progress-shimmer` definido en
     `packages/config/tailwind/theme.css`) y barra estática rellena con
     `prefers-reduced-motion` (`motion-reduce:animate-none`).
   - `RouteLoadingSkeleton` (normaliza la barra final vía el mapper de la app):
     `catalog`, `product`, `panel-list`, `panel-form`, `panel-dashboard` y
     `generic` de fallback; wrapper `role="status"` `aria-live="polite"` con
     `Cargando pantalla…` y bloques `Skeleton` de `@tucatalogo/ui` (ya
     `aria-hidden`, tokens y `motion-reduce:animate-none`).
   - En `StorefrontShell`, `PanelShell` (web), `AppShell`/`AuthShell` (console)
     y `PendingMain` (commercial, usado por landing, registro y legales):
     `NavigationPendingContent` en cross-route (`showPending && isRouteChange &&
     targetPathname`) muestra el skeleton del destino y oculta el contenido
     saliente con `hidden` + `aria-hidden` manteniendo header/sidebar/chrome;
     same-route no muestra skeleton, atenúa el contenido (`opacity-60`,
     `motion-reduce:transition-none`) y marca `aria-busy="true"` en `<main>`.
     La home `/` de web no recibe wrapper ni pierde `h-dvh`;
     `ScrollRestoration`, `shouldRevalidateRoot`, `?siteId` y los modales no
     cambian.

## Consecuencias

- Sin migraciones ni cambios en el contrato público del API; el envelope
  `{error:{code,message,reason,details,requestId}}` ya incluía `code` en
  `errorHandler`/`notFoundHandler`.
- Los tests de action dejan de usar URLs limpias y reproducen el `.data`
  real del navegador; los helpers de normalización quedan fuera de `apps/*`.
- Cualquier código nuevo con un `code`/`reason` de error/éxito debe añadirlo
  al mapa único de `packages/shared/src/libs/error-copy.ts`; si un componente
  nuevo necesita feedback no navegante, debe usar
  `useMutationFeedback`/`PanelToaster` y fetcher, no `fetch` ni `window.location`.
- `RouteErrorView` registra en cliente (el servidor ya registra 5xx/transporte
  con `requestId` en `fail`/logs del worker); 404 no genera log.
- El guard es un test de higiene; cualquier excepción legítima futura debe
  documentarse aquí y acotarse en el test, no relajarse de forma global.

## Checklist de revisión

- [ ] ¿La URL final tras cualquier acción del panel es canónica (sin `.data` ni
      `_routes`)? ¿Los redirects usan `panelHref`/`storeHref`/`catalogHref` y no
      `request.url`?
- [ ] ¿Las actions devuelven `{ok:true,...}`/`{ok:false,code,fieldErrors?}` o
      `throw redirect(canónica)`? ¿Las mutaciones no navegantes usan
      `useFetcher`/`fetcher.Form` + revalidación + aviso único con toast de Sonner
      sin `?ok=`, dejando inline `PanelFlash` y `fieldErrors`? ¿El `<Toaster />`
      es único, SSR-safe, con tokens del panel, español, top-right, z-index sobre
      overlays y reduced motion?
- [ ] ¿El copy de error/éxito sale del mapa por `code`/`reason` (o
      `successMessage` explícito) y nunca de `error.message`/`data.message`?
- [ ] ¿Los `fieldErrors` se pintan por campo y los 5xx/transporte se distinguen
      de la validación, con `requestId` solo en logs?
- [ ] ¿El `ErrorBoundary` usa copy fijo 404/503/genérico, no pinta detalles
      internos y no registra 404?
- [ ] ¿Alguna petición sale por `createServerApi`/`sendMutation` (binding o
      `API_INTERNAL_URL`; sin binding → 503 + log; sin `host` reenviado;
      `content-type: application/json` con body JSON; Zod en salida)?
- [ ] ¿Los tests de action de `apps/*` usan `actionRequest` de
      `@tucatalogo/shared/testing` (Request `.data?_routes=...`)?
- [ ] ¿El guard `navigation-hygiene.test.ts` pasa sin excepciones nuevas no
      documentadas?
- [ ] ¿El loading de navegación respeta el delay de 120 ms, excluye submits/POST
      same-route/`useFetcher`, no muestra skeleton en same-route, oculta el
      `Outlet` en cross-route y no añade wrapper a la home? ¿Respeta
      `prefers-reduced-motion` y mantiene un solo anuncio accesible?
- [ ] ¿Los cambios de API/DB son compatibles hacia atrás y sin migraciones
      innecesarias? ¿Se ejecutaron `pnpm test:all`, `pnpm typecheck` y
      `pnpm exec eslint apps packages e2e --max-warnings 0`?
