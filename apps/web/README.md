# `@tucatalogo/web`

Storefront público por subdominio y `/panel-admin` del dueño, en un solo worker
React Router v8 (framework mode) sobre Cloudflare Workers con service binding
hacia `apps/api`.

## Rutas

| Ruta | Contenido |
| --- | --- |
| `/` | Home tipo linktree sin chrome del storefront: logo (si hay), nombre, bio (`store.bio`, si hay) y botones-enlace apilados en orden de `sortOrder`; sin enlaces válidos muestra un `EmptyState` en español («a la espera de configuración») con CTA «Ver catálogo» (`catalogHref`, conservando `?siteId` en dev/local) y sin redirigir (`#77`); landmark `<main>` de pantalla fija (`h-dvh max-h-dvh overflow-hidden`, #28) con el gradiente `--bg-home` a pantalla completa y el bloque `max-w-md` centrado horizontalmente y alineado arriba (sin centrado vertical, tipo Linktree, #26) (sin header, footer, barra de contacto ni toggle de modo; sin scroll vertical ni horizontal y el contenido que excede la pantalla queda recortado); externas con `noopener noreferrer`, internas conservan `?siteId` en dev/local |
| `/catalogo` | Única página de catálogo (layout vitrina): H1 siempre `Catálogo`; barra de contacto si hay dirección/teléfono, header sólido sin nav Inicio/Catálogo ni hamburguesa, buscador de un solo icono de lupa con botón X (`aria-label="Limpiar búsqueda"`) solo con texto, que limpia `q`/`page` conservando el resto de filtros y enfoca el input, toggle de modo solo icono, sidebar sticky de filtros ≥1024px, botón `Filtros` y modal de filtros en móvil (`ResponsiveModal` de `@tucatalogo/ui`: bottom sheet de 90dvh con animación de apertura/cierre respetando reduced motion y drag-to-close desde handle o header con umbral ~120px; Ordenar vive dentro del modal), orden solo en desktop, chips pill sin contadores ("Todos"), paginación de 24 y cards planas (`ProductCard` con inset, imagen al radio `--radius-card` sobre `surface-container`, fila única título/precio con precio `shrink-0 whitespace-nowrap tabular-nums text-price`, y línea secundaria con el nombre real de la categoría de la tienda o `humanizeCategorySlug`, omitida sin categoría); filtrar/ordenar/buscar/limpiar conserva la posición de scroll (la paginación sí sube al inicio) |
| `/catalogo?category=&q=&maxPrice=&sort=&page=` | Catálogo con filtros por query GET (compartible, conserva `?siteId` en dev/local); `maxPrice` en unidad mínima; `sort` = `default`, `price-asc`, `price-desc` |
| `/productos` | Redirección permanente 301 a `/catalogo` conservando la query |
| `/producto/:slug` | Ficha: galería, precio con la moneda de la tienda, descripción, WhatsApp y «Agregar al carrito» |
| `/cart-check` | Resource route same-origin (`GET ?ids=`) para reconciliar el carrito con el catálogo vía service binding |
| `/store-events` | Resource route same-origin (`POST`, beacon) que recibe lotes de eventos anónimos del storefront y los reenvía al API vía service binding (E06) |
| `/color-mode` | Resource route (POST) que persiste la cookie `color_mode` y redirige |
| `/sitemap.xml` | Sitemap por tienda: `/`, `/catalogo`, `/catalogo?category=<slug>` y `/producto/<slug>` |
| `/robots.txt` | `Disallow: /` fuera de producción; sitemap en producción |
| `/panel-admin` | Panel por rol (`owner`, `editor`, `reader`): dashboard con estadísticas V1 (`?period=7d|30d`, tarjetas con variación y conversión, serie diaria SVG, top 5 por vistas), login/CRUD/settings; `/panel-admin/enlaces` gestiona los enlaces de la home (con presets Catálogo/WhatsApp/Instagram/Facebook/TikTok/Otro) y settings incluye la bio, Dirección/Teléfono opcionales y WhatsApp con selector de país + número local |
| `/panel-admin/miembros` | Gestión de equipo e invitaciones pendientes (solo `owner`) |
| `/panel-admin/invitacion` | Aceptación pública de invitación (`?token=`) con alta de nombre y contraseña |
| `/health` | Smoke del worker (no resuelve tienda) |

El layout de referencia es el **layout vitrina** (`layouts/vitrina/*.html`), combinable con cualquier tema; los HTML solo documentan estructura y no se sirven. El shell vitrina (barra de contacto, header sólido con marca, buscador y toggle de modo solo icono, footer con marca/contacto/categorías/copyright/moneda) envuelve `/catalogo` y `/producto`; la home `/` es la excepción sin shell (#17). No monta nav Inicio/Catálogo ni hamburguesa/menú móvil (#24: el patrón queda aislado en `app/components/mobile-nav-menu.tsx` sin usos, con `Link` de react-router y sin contadores).

### Filtro `Precio máximo` (`/catalogo`)

- Campo de texto con `inputMode="decimal"`, placeholder de ejemplo y una sola
  etiqueta `Precio máximo (<MONEDA>)` en el sidebar de escritorio (borde
  `border` y radio `--radius-input`, 8px) y dentro del modal móvil (borrador +
  footer Limpiar/Cancelar/Aplicar, `Limpiar` vacía el borrador sin tocar la
  URL). En escritorio no hay botón Aplicar: se aplica con Enter y al perder el
  foco (blur) solo si el valor difiere del ya aplicado. El blur navega con el
  valor validado para cualquier objetivo (buscador, Ordenar, paginación,
  footer, body, Tab); solo si el foco pasa a un chip de categoría del sidebar
  (`data-preserves-pending-max-price`) difiere la navegación y los enlaces de
  categoría conservan el valor validado pendiente (`effectiveMaxPrice`).
  Acepta "abc" y lo rechaza con error accesible sin navegar (limpiando el
  pendiente). La variante de chip compartida está en `app/lib/category-chips.ts`
  (chips móviles, sidebar y radios del modal).
- El usuario escribe en unidades de la moneda de la tienda y la URL lleva
  `?maxPrice=` en **unidad mínima** (`42` → `4200`, `38.5` → `3850`), calculado
  con `CURRENCY_MINOR_EXPONENT` sin errores de coma flotante
  (`lib/catalog-filters.ts`: `majorToMinor`/`minorToMajorInput`). El API filtra
  de forma inclusiva `priceMinor <= maxPrice` antes de paginar.
- Saneo en el frontend (`lib/urls.ts: parseMaxPriceParam`): `maxPrice=` vacío,
  negativo, decimal, no numérico o > `100_000_000` se descarta y no se reenvía
  al API; el catálogo responde 200 sin filtro de precio (nunca 500). El valor
  aplicado se refleja en el campo al cargar.
- El tope de la moneda de la tienda (`MAX_PRICE_MINOR /
  10**CURRENCY_MINOR_EXPONENT[moneda]`) se valida en cliente. Al aplicar (Enter
  o blur en escritorio; `Aplicar` en el modal), un valor no vacío e inválido
  (texto, negativo, más decimales de los permitidos o sobre el tope) muestra un
  error accesible con `aria-invalid`, `aria-describedby` y `role="alert"` junto
  al input (componente `Input` de `@tucatalogo/ui`), con mensaje que distingue
  rango y decimales (`entre 0 y 1 000 000, máximo 2 decimales` según la
  moneda), y **no** navega ni borra en silencio el filtro; vaciar el campo y
  aplicar sí lo quita. El error se limpia en cuanto cambia la URL del catálogo
  (categoría, búsqueda, precio…), tanto en el sidebar de escritorio como en el
  modal móvil.
- **Scroll:** cambiar filtros, orden, búsqueda o limpiar en `/catalogo` es una
  navegación SPA con `preventScrollReset` (el scroll no vuelve al inicio) y el
  root no revalida su loader (`shouldRevalidate` en `root.tsx`) cuando solo
  cambia la query del catálogo; sí revalida si cambia tienda/`siteId`, modo,
  sesión o ruta. La paginación NO usa `preventScrollReset`: cambiar de página
  sube al inicio. Una URL compartida o recarga directa rehidrata el catálogo
  con scroll normal.
- **Requiere JavaScript**: la conversión a unidad mínima se hace en el cliente.
  Sin JS el campo `Precio máximo` no aplica filtro (el formulario del sidebar
  conserva el resto de la query y muestra un aviso `<noscript>`).
- El badge de filtros activos del botón `Filtros` en móvil cuenta `maxPrice` como 1 filtro
  (2 si además hay categoría) y es `aria-hidden` (no altera el nombre accesible).
  Paginación, orden, enlaces de categoría, chips, buscador global, canonical y
  `Limpiar` conservan o quitan `maxPrice` según corresponda; `/productos` y `/`
  lo conservan en el redirect.
- Chips de categoría unificados (pill `min-h-8`, "Todos", sin contadores),
  hover con `--color-surface-container-high`, y columna `Catálogo` del footer.
  Radios por ExtraVars: `--radius-input` (8px) para inputs y grupos
  `[input][button]`, `--radius-search` (12px) para buscador y botón `Filtros`;
  `--color-surface-container` es el fondo de imagen de las cards. `/panel-admin`
  emite sus propias ExtraVars explícitas desde `renderAdminCss` en claro y oscuro.

## Resolución de host

`app/lib/host.ts` → `resolveStoreSlug(hostname, appDomain, { siteId, allowSiteId })`.

- `slug.tucatalogo.live` → slug `slug`.
- El apex `tucatalogo.live` (commercial), `www`, `console.tucatalogo.live` y
  `bucket.tucatalogo.live` **no** son tiendas: aunque el wildcard `*` los cubra,
  `web` los rechaza por la lista de reservados (defensa en profundidad).
- Subdominios anidados, hosts ajenos y slugs reservados → 404 (la respuesta no
  distingue tienda inexistente, suspendida o eliminada).
- `?siteId=<slug>` sustituye al host **solo** en `local`/`development`. En
  producción → 400 + log. No otorga permisos: es resolución de host, no un
  `storeId` de confianza.
- El slug se propaga en todos los enlaces internos durante dev/local para que
  la navegación siga funcionando sin wildcard DNS.

## Tema, modo y `/panel-admin`

- `app/lib/theme-head.ts`: `renderThemeBootstrap` valida tema/modo y
  `renderThemeCss`/`renderFontFaceCss` producen el CSS que el root inyecta en el
  `<head>` **después** del CSS de Tailwind y antes de cualquier contenido.
  El color lo define el tema: el `primary_color` legado de la tienda no se lee
  ni se pasa al injector (se retiró del contrato en el issue #9; la columna
  legada se limpia en una migración posterior según ADR 0003). Tema inválido en
  D1 → 500 + log; nunca un tema por defecto.
- `<html data-theme="…" data-color-mode="…">`; las fuentes del tema activo se
  precargan y el `@font-face` solo incluye sus familias (3 en Rosé: Fraunces,
  Overpass y Azeret Mono; una en Urban Slate).
- `/panel-admin` usa `renderAdminCss({ surface: "panel-admin", primaryColor })`
  con el primario del **modo activo** del **tema** de la tienda
  (`defaultPrimaryColor` en claro, `modes.dark.primary` en oscuro; sin sesión,
  `PANEL_BASE_ACCENT`) y `<html data-surface="panel-admin">`, sin
  `data-theme` ni fuentes decorativas, emitiendo sus ExtraVars por modo. Todas
  las rutas del panel (incluida `/panel-admin/settings`) comparten la misma base neutra.
- Favicon dinámico: `root.tsx` emite `<link rel="icon">` (PNG 32×32) y
  `<link rel="apple-touch-icon">` (PNG 180×180) de la tienda resuelta en servidor
  (vía `MEDIA_BASE_URL`, también con `?siteId` en dev/local y en `/panel-admin`),
  generados en el cliente por `normalizeLogo` al subir el logo; sin logo o tras
  borrarlo cae a `/favicon.svg` (icono TC) y `/favicon.ico` sigue redirigiendo
  con 308 a `/favicon.svg`.
- `/panel-admin/settings` no tiene selector de color: el tema se elige con el
  componente reutilizable `ThemeSelector`/`ThemePreview` de `@tucatalogo/ui`
  (radios accesibles, preview aislado por tarjeta con `data-theme`/
  `data-color-mode` e `isolation: isolate`); el action escribe `themeId` y no
  envía `primaryColor` al API. La página no inyecta CSS global de los 5 temas ni
  `@font-face` decorativas: cada preview declara sus variables y fuentes dentro
  de su contenedor.
- Teléfono y WhatsApp en `/panel-admin/settings` usan un `Select` con label
  visible «Código de país» y nombre accesible distinto vía `aria-label`
  («Código de país del teléfono» / «Código de país de WhatsApp»), con opciones
  de solo prefijo (`app/lib/phone-countries.ts`: `+58` por defecto vacío, `+34`,
  `+57`, `+54`, `+1` y «Otro») + input de número local. Al guardar se mantienen
  los mismos campos y formatos (`phone` = `+<código> <local>`, `whatsappNumber` =
  `<código><local>` E.164 sin `+`; con «Otro» se envía el número internacional
  completo intacto). Al cargar un valor guardado se separa país/local por el
  prefijo más largo («58», «34», «57», «54» y luego «1»); si el prefijo no está
  listado (p. ej. `+52`) se preselecciona «Otro» sin reinterpretar. Vacío guarda
  `null`; país elegido con local vacío muestra error en español en
  `fieldErrors.phone`/`fieldErrors.whatsappNumber` y no persiste el código solo.
- Presets de `/panel-admin/enlaces` (`app/lib/link-presets.ts` + tarjeta «Nuevo
  enlace» de `links.tsx`): botones Catálogo (`label` «Catálogo», url
  `/catalogo`), WhatsApp (`https://wa.me/<número>`, usando el `whatsappNumber`
  de Ajustes si existe; si no, pide el número E.164 sin `+`, 8–15 dígitos),
  Instagram (`https://instagram.com/<usuario>`), Facebook
  (`https://facebook.com/<usuario>`), TikTok (`https://www.tiktok.com/@<usuario>`)
  y «Otro» (solo limpia los campos). Los usuarios se normalizan quitando `@` y
  espacios (`@ mi.usuario ` → `mi.usuario`). Los presets solo rellenan `label` y
  `url` editables y el usuario envía con el `intent=create` existente; nunca
  crean el enlace por su cuenta y quedan deshabilitados con el tope de 10. Un
  número/usuario inválido muestra el error de campo en español junto al input
  (copy en el mapa único `packages/shared/src/libs/error-copy.ts`, reasons
  `LINK_WHATSAPP_NUMBER_INVALID`/`LINK_USERNAME_INVALID`) y no rellena ni guarda
  nada; la validación final sigue siendo `storeLinkCreateSchema` en el action.
- Modo oscuro: cookie host-only `color_mode` (sin `Domain`), leída en el loader.
  El POST de `/color-mode` responde 303 con `Set-Cookie`; el HTML siguiente ya
  sale en el modo correcto (sin FOUC ni `useEffect`), incluido el gradiente
  `--bg-home` de la home linktree (ExtraVar por tema y modo del emisor).
- Control de modo unificado (#40): storefront y panel usan el mismo
  `ColorModeToggle` (`app/components/color-mode-toggle.tsx`): icono luna/sol del
  modo siguiente, sin texto visible, `aria-label` «Activar modo oscuro/claro» y
  target ≥40px. Cada superficie pasa su `action` de POST: `/color-mode` con
  cookie host-only `color_mode` (storefront) y `/panel-admin/mode` con cookie
  host-only `panel_color_mode` (panel). `lib/color-mode.ts` mantiene ambos
  lectores/emisores separados: cambiar el modo en una superficie no toca la
  cookie de la otra.
- `/panel-admin`: el header conserva estado de la tienda, badge del rol, correo y el toggle de
  modo; «Cerrar sesión» vive en el sidebar (escritorio y diálogo móvil) junto a
  «Ver tienda», como `<Form method="post">` a `/panel-admin/logout` con
  `Button type="submit"` (`min-h-11`, activable con clic, Enter o Space); «Salir»
  ya no aparece en el header.
- Roles, miembros e invitaciones (#86, #87; ver [`PLAN.md`](../../PLAN.md) y [`docs/adr/0005-roles-por-tienda.md`](../../docs/adr/0005-roles-por-tienda.md)):
  - `PanelShell` y las rutas del panel filtran navegación y mutaciones con la matriz única de `@tucatalogo/shared` (`can`/`canRead`/`canWrite`): `owner` ve todo; `editor` edita Productos/Categorías/Hero/Enlaces/Ajustes/Logo sin Miembros ni suspender/reactivar/eliminar tienda; `reader` consulta Dashboard/Productos/Categorías/Hero/Enlaces en solo lectura, sin Ajustes ni Miembros ni llamadas a `getPanelStore` (por esa degradación ve avatar con inicial en lugar de logo y banner genérico sin motivo de suspensión). Con la tienda suspendida, `editor` y `reader` acceden al panel con el banner informativo pero sin acciones de estado (`403 ROLE_FORBIDDEN` en API).
  - Un miembro expulsado (`403 STORE_MISMATCH`) es tratado como sesión inválida y redirige a `/panel-admin/login`.
  - `/panel-admin/miembros` (solo `owner`) usa `useFetcher` + `sendMutation`/`MutationResult` y `PanelToaster` de Sonner para invitar (`editor`/`reader`), reenviar, cancelar, alternar `editor`↔`reader` y expulsar con confirmación.
  - `/panel-admin/invitacion` (pública, fuera de `app-layout`) valida `?token=`, muestra vista previa o el copy #83 sin formulario si es inválida/expirada/usada/cancelada, y redirige a `/panel-admin/login?ok=invitation-accepted` al completar el registro.
- La home linktree resuelve los enlaces con `listPublicStoreLinks` y los pinta
  con `Linktree` (`app/components/linktree.tsx`): logo/nombre/bio sin
  placeholders cuando faltan datos y botones `w-full`; `app/lib/home.ts`
  descarta esquemas peligrosos (`javascript:`, `data:`, `mailto:`, `//`, `/\`)
  y conserva `?siteId` en rutas internas durante dev/local. Sin enlaces que
  mostrar (0 o todos descartados), `Linktree` pinta un `EmptyState` del tema
  («Esta página está a la espera de configuración») con CTA «Ver catálogo»
  (`Link` de react-router a `catalogHref`, conservando `?siteId` en dev/local)
  dentro de la pantalla fija; conserva logo/nombre/bio y `/` responde 200 sin
  redirigir (#77). Con al menos un enlace válido el estado vacío no aparece.
  El `<main>` de la
  home es de pantalla fija (`h-dvh max-h-dvh overflow-hidden`, #28) con el
  gradiente `--bg-home` y el bloque `max-w-md` centrado horizontalmente y
  alineado arriba (sin centrado vertical); `root.tsx` no la envuelve en
  `StorefrontShell`, así que no lleva header, footer, barra de contacto ni
  toggle de modo (el modo oscuro sigue entrando por cookie/`colorModeDefault`
  en SSR). La home no hace scroll vertical ni horizontal: si el contenido
  excede la pantalla queda recortado. El `body` global (root y `app.css`) usa
  `min-h-dvh`/`100dvh` y nunca `100vh`, que en móvil real con barra de URL
  visible es mayor que `innerHeight` y reintroduciría scroll. `/catalogo` y
  `/producto` conservan su scroll normal.
- Fuentes: copia de `packages/themes/fonts` en `public/fonts` (ver su README).

## Loading de navegación

- La lógica y los componentes son compartidos (#60): `@tucatalogo/shared`
  expone `DEFAULT_NAVIGATION_DELAY_MS`, `resolveNavigationFlags` y
  `scheduleNavigationPending`; `@tucatalogo/ui` expone `useNavigationPending`,
  `NavigationPendingProvider`/`useNavigationPendingState`/`useNavigationPendingView`,
  `NavigationProgress`, `RouteLoadingSkeleton` (con mapper extensible
  `createSkeletonKindResolver`) y `NavigationPendingContent`. `web` solo define
  sus reglas de rutas en `app/lib/skeleton-routes.ts`.
- La barra superior (`NavigationProgress`) se monta desde el Layout de `root` y
  los shells (`StorefrontShell` y `PanelShell`) consumen el mismo estado de
  navegación vía `NavigationPendingProvider`. Un solo timer anti-flicker de
  120 ms (`DEFAULT_NAVIGATION_DELAY_MS`), SSR-safe y sin duración mínima; no se
  reinicia si cambia el destino a mitad de la navegación.
- `resolveNavigationFlags` excluye `submitting`, el POST same-route con
  revalidación y `useFetcher` (esos flujos mantienen el `Button loading`/toast de
  Sonner). Incluye GET cross-route y same-route y el POST que redirige a
  otra ruta.
- Cross-route: `NavigationPendingContent` muestra el skeleton del pathname
  destino (catálogo, producto, listado/formulario/dashboard del panel o genérico
  según `resolveSkeletonKind`) y el `Outlet` saliente queda `hidden` +
  `aria-hidden`, con header/sidebar/footer intactos. Same-route (filtros,
  búsqueda, orden o paginación de `/catalogo`): sin skeleton; el contenido se
  atenúa (`opacity-60`) y `<main>` lleva `aria-busy="true"`. La home `/` no se
  envuelve y conserva su `h-dvh max-h-dvh overflow-hidden`.
- La barra usa `z-[60]` (por encima de los overlays `z-50`), `role="progressbar"`
  sin `aria-live`; el único anuncio accesible es el wrapper
  `role="status" aria-live="polite"` del skeleton con `Cargando pantalla…`.
- Reduced motion: barra estática/rellena y `Skeleton`/spinner de `Button` sin
  animación (`motion-reduce:animate-none`); tokens semánticos, sin hex.

## Botones con loading

- `Button loading` (de `@tucatalogo/ui`) conserva dimensiones y nombre accesible:
  oculta solo visualmente el contenido (`children` + `leftIcon`/`rightIcon`) con
  `opacity-0` manteniéndolo en el layout y en el árbol accesible, añade
  `disabled` + `aria-busy` y pinta un único spinner `aria-hidden`
  (`motion-reduce:animate-none`) centrado (`absolute inset-0 m-auto`) con escala
  por `size` (`sm` 2.5 / `md` 3 / `lg` 4 / `icon` 4). Con `rightIcon` este se
  oculta con el resto (el spinner no ocupa su slot); con `asChild` no se pinta
  spinner y se comunican `aria-busy`/`aria-disabled` (ver
  `packages/ui/AGENTS.md`).
- Las mutaciones del panel/auth pasan `loading={pending|submitting|busy}` con
  label fijo (`Crear producto`, `Guardar cambios`, `Actualizar logo`,
  `Iniciar sesión`, `Enviar enlace`, `Cambiar contraseña`, etc.) y mueven los
  textos de progreso (`Optimizando…`, `Subiendo…`, `Guardando…`, `Entrando…`,
  `Enviando…`) a un `role="status"` separado. Las imágenes de producto no
  tienen botón de subir (#104): el dropzone `ImageDropzone` sube al elegir o
  soltar, se marca ocupado (`busy` → `aria-busy` + input deshabilitado) y
  anuncia `Optimizando…`/`Subiendo…` en su `role="status"`. Los botones antes solo `disabled`
  (categorías, enlaces, hero, ajustes, edición/lista de productos y confirmar
  de `ConfirmDeleteDialog`) también muestran spinner. Tras un fallo `ok:false`
  el botón vuelve habilitado con su label original (sin estado loading pegado).

## Datos y errores

- Todo dato viene de `packages/api-client` en loaders/actions/resource routes.
  El navegador nunca llama al API. El contrato completo de motor, navegación y
  feedback está en [`docs/adr/0004-request-navigation-contract.md`](../../docs/adr/0004-request-navigation-contract.md).
- Peticiones de servidor con `createServerApi(runtime)`/`sendMutation` sobre el
  binding o `API_INTERNAL_URL`; cabeceras por allowlist (nunca `host`), salida
  validada con Zod, envelope `{error:{code,message,reason,details,requestId}}`
  mapeado a `code`/`fieldErrors`. Binding ausente → 503 + log sin `fetch`.
- Sin configuración (`ENVIRONMENT`, `APP_DOMAIN`, `API`/`API_INTERNAL_URL`) →
  503 + log; fallo del API → 502; validación propia → 400.
- Destinos de navegación fijos con `panelHref`/`storeHref`/`catalogHref` o
  `documentPath`/`documentUrl` de `@tucatalogo/shared` (sin `.data` ni
  `_routes`). Prohibido `new URL(request.url)` para navegar, `new Response` con
  `location`, `.data` literal y `fetch(`/`window.location` en componentes
  (guard `test/navigation-hygiene.test.ts`).
- Actions del panel: `{ok:true,...}`/`{ok:false,code,fieldErrors?}` o
  `redirect` canónico; mutaciones no navegantes con `useFetcher`/`fetcher.Form`,
  revalidación y aviso único con toast de Sonner (`useMutationFeedback` /
  `useLatestPanelFeedback` y un solo `PanelToaster` montado en `PanelShell`) sin
  `?ok=` en la URL. `PanelFlash` (`?ok=`) y la validación inline
  (`PanelAlert`/`fieldErrors`) se quedan inline; los errores con `fieldErrors`
  no disparan toast cuando la pantalla pinta esos campos (`fieldErrorsPainted`;
  los consumidores que no los pintan pasan `false` para no suprimir el toast) y
  `product-form`/`settings-form` lo suprimen con `showInlineError`. El toaster es SSR-safe (`useState(false)` + `useEffect`),
  solo panel, con tokens del panel, etiquetas en español, arriba-derecha,
  `z-[70]` sobre `Dialog` (`z-50`) y `NavigationProgress` (`z-[60]`),
  `prefers-reduced-motion` y `pointer-events` normal; ids estables por
  tono+texto y `visibleToasts={1}` evitan apilado. Copy en español por
  `code`/`reason` desde el mapa único de `@tucatalogo/shared`
  (`src/libs/error-copy.ts`); `app/lib/panel-feedback.ts` conserva hooks,
  contrato y lógica pura `{tone,message,id}` (nunca `error.message` crudo).
- `ErrorBoundary` común `RouteErrorView`: copy fijo 403 («Sin permiso»,
  `ROLE_FORBIDDEN`)/404/503/genérico y diagnóstico (con `requestId`) solo en
  logs; 403/404 sin log. Tests de actions con `actionRequest` de
  `@tucatalogo/shared/testing`.
- `packages/api-client` transporta HTML ya formateado (precios) para no cargar
  Zod en el cliente.
- `StoreSummary`/`RootData` (`app/lib/store-context.ts` + `app/root.tsx`) expone
  `whatsappNumber: string | null` junto a `hasWhatsapp` (sin exponer
  `whatsappMessageTemplate` ni alterar el HTML del storefront; ver `PLAN.md`).
- `?category=` inexistente devuelve `404 CATEGORY_NOT_FOUND` en el API; el
  catálogo lo muestra como estado vacío `Esa categoría no existe` (200) para no
  romper la navegación.

## Imágenes

- `app/lib/image-normalize.ts` valida JPG/PNG/WebP de hasta 2 MB y normaliza en el navegador a WebP real (cabecera `RIFF....WEBP`) sin EXIF: producto full 1600 + thumb 600, logo 1600 con favicon PNG 32×32 y `apple-touch-icon` PNG 180×180, y hero desktop 1600×900 / mobile 900×1200 con recorte centrado.
- Si `supportsWebpEncoding()` es `true` (Chrome/Firefox/Edge) usa el canvas nativo (`toBlob`/`convertToBlob` con `image/webp`) sin cargar nada extra en el bundle inicial. Si es `false` (Safari/WebKit en iOS/macOS, donde `toDataURL`/`toBlob` devuelven PNG) importa bajo demanda `app/lib/webp-wasm-encoder.ts` (`@jsquash/webp` 1.5.0) y codifica el `ImageData` del canvas ya redimensionado; los `.wasm` se emiten como assets estáticos de Vite (`?url`) y el import dinámico nunca corre en SSR/Worker. El resultado se valida con la cabecera `RIFF....WEBP`; si el encoder falla al cargar o codificar se lanza un error explícito en español y nunca se sube PNG/JPEG.

## Carrito del storefront (estado cliente y UI)

- Estado 100 % cliente en `app/lib/cart-store.ts` (#93, E04). Sin Zustand ni API: `useCart(slug)` usa `useSyncExternalStore` + `getServerSnapshot` con snapshot estable y persiste en `localStorage` bajo `tucatalogo:cart:<slug>`, así que dos tiendas nunca comparten items.
- SSR-safe: servidor y primera pintura renderizan 0 items (sin hydration mismatch ni acceso a `window`/`localStorage` durante el render); un `useEffect` hidrata tras montar y notifica a los suscriptores. `CartItem` = `id`, `slug`, `name`, `priceMinor` (entero >= 0), `currency`, `image` (thumb nullable) y `qty` (1–99).
- Operaciones: `addItem(input, qty?)` (con `qty` opcional suma esas unidades o crea con esa cantidad, con tope 99 y una sola persistencia/notificación; por defecto suma 1 si ya existe o crea con qty 1), `increment`, `decrement` (mínimo 1; no-op en 1), `removeItem`, `refreshItems` (actualiza snapshots frescos de items `active` preservando `qty`) y `clear`; tope 99. Al hidratar, un `qty` fuera de rango se clampa a [1, 99]; un JSON corrupto o items que no pasan la validación descartan el storage y limpian la clave, arrancando vacío sin lanzar.
- Selectores: `selectTotalUnits` (`Σ qty`) y `selectTotalMinor` (`Σ priceMinor × qty`, enteros en unidad mínima; la UI los formatea con `formatPriceMinor` de `@tucatalogo/shared`). Lógica pura testeable sin jsdom en `test/cart-store.test.ts`. Ver [`PLAN.md`](../../PLAN.md).
- UI (#94, E04): `StorefrontCart` (`app/components/cart-sheet.tsx` + `cart-fab.tsx`) se monta en `root.tsx` solo en la rama storefront con tienda (también sobre la home `/`, sin tocar su layout fijo). FAB `fixed` abajo-derecha de 56px con bolsa de `@tabler/icons-react` (versión exacta solo en `apps/web`), nombre accesible con la cantidad solo si hay unidades y badge sobre `--color-danger` solo con items; `z-40` (debajo de `NavigationProgress` `z-[60]` y del `Dialog` `z-50`). Abre un `Dialog side="right"` de `@tucatalogo/ui` (`w-[88%] max-w-[22rem]`, alto completo, lista con scroll y footer fijo, tokens del tema, drawer que entra desde el borde derecho y sale hacia la derecha con `data-[state=open]:animate-drawer-in`/`data-[state=closed]:animate-drawer-out` de 250 ms en `packages/config/tailwind/theme.css` — `translate` horizontal, sin fade ni escala, #117 — y `motion-reduce:animate-none!`): items con thumb, precio, stepper `− qty +` (targets ≥ 40px, `−` deshabilitado en 1, tope 99) y papelera; total entero formateado con la moneda de la tienda; estado vacío con CTA «Ver catálogo» (`catalogHref`, conserva `?siteId`) sin «Continuar»; «Seguir comprando» cierra sin navegar; «Continuar» solo con `whatsappNumber` usando `buildCartWhatsappUrl` de `@tucatalogo/shared` y abriendo `https://wa.me/...` en pestaña nueva (y deshabilitado si quedan 0 items disponibles). El estado abierto/cerrado vive en `app/lib/cart-ui.ts` (`openCartSheet`/`closeCartSheet`/`useCartSheetOpen`, SSR-safe); solo el FAB abre la hoja (#151). Sin la sección de entrega (ver [`PLAN.md`](../../PLAN.md)).
- Reconciliación (#95, E04): al abrir la hoja, `OpenCartSheet` consulta una vez por apertura el resource route same-origin `GET /cart-check?ids=...` (`app/routes/cart-check.ts`) vía `useFetcher`, validando entrada y salida con los schemas Zod de `@tucatalogo/types` sobre `getPublicProductsStatus` (service binding; sin tienda → 404, ids inválidos → 400, sin binding/transporte → 503 + log; los errores responden `{error:{code,message,requestId?}}` y el cliente solo lee `code`). Los ids se deduplican y, si superan `PUBLIC_PRODUCT_STATUS_MAX_IDS` (100), se consultan en cargas secuenciales de como máximo 100 que se combinan antes de aplicar (`planCartCheckBatches`/`mergeCartCheckBatch`); si una respuesta 200 omite algún id pedido, la reconciliación cuenta como fallo y no aplica availability parcial. `app/lib/cart-reconcile.ts` clasifica los resultados: `inactive` se marca «No disponible» y `deleted` (incluidos ids inexistentes o ajenos) «Producto eliminado», conservando su snapshot y la papelera, con stepper deshabilitado y excluidos del total y del mensaje de WhatsApp; los items `active` con nombre, precio, moneda o imagen distintos refrescan el snapshot persistido vía `refreshItems`. Si `/cart-check` falla o responde inválido, la hoja sigue usable con el snapshot local y muestra un aviso discreto con botón «Reintentar».
- Cards y ficha (#92, E04): `ProductCard` deja el `<Link>` para imagen, título, precio y categoría y saca fuera del enlace los botones icono-solo ≥ 40px de WhatsApp (`IconBrandWhatsapp`, solo si `resolveWhatsappLink(product.whatsappUrl)` tiene valor, `target="_blank" rel="noopener noreferrer"`) y `+` (`IconPlus`, suma 1 al carrito y muestra el toast «Producto agregado al carrito.» sin abrir la hoja); badge flotante `CartQtyBadge` con la cantidad del producto en el carrito (`--color-danger` / `--color-text-inverse`) solo con qty > 0, invisible en SSR. La ficha añade `AddToCart`: stepper 1-99 junto a «Agregar al carrito» que agrega `qty` unidades (tope 99) y muestra el mismo toast sin abrir la hoja, sin mover el CTA «Pedir por WhatsApp». El toast (#151) sale de `notifyCartAdded()` (`app/lib/cart-toast.ts`, `toast.success` de Sonner con id estable que reemplaza sin apilar) y lo pinta `StorefrontToaster` (`app/components/storefront-toaster.tsx`), montado en `root.tsx` junto a `StorefrontCart` solo en la rama storefront con tienda (también en `/`), nunca en `/panel-admin` (que usa `PanelToaster`): SSR-safe, tokens del tema de la tienda, arriba-derecha, `z-[70]` y `prefers-reduced-motion` respetado.
- Captura de eventos (#154, E06; ver [`PLAN.md`](../../PLAN.md)): `app/lib/store-events.ts` acumula en memoria, por (producto, evento) con conteo, `product_view` (al montar la ficha con `useTrackProductView`, `app/lib/use-track-product-view.ts`), `add_to_cart` (el `+` de `ProductCard` y «Agregar al carrito» de `AddToCart`: 1 evento por clic, no `qty`, para contar intenciones igual en card y ficha) y `whatsapp_order` (solo «Continuar» de la hoja del carrito: un evento por producto disponible del pedido; ningún otro enlace a WhatsApp lleva evento). El lote sale con `navigator.sendBeacon(storeEventsHref({ siteId }), Blob JSON)` al llegar a `STATS_EVENT_BATCH_MAX` (50), en `pagehide`, en `visibilitychange` → `hidden` y siempre en el clic de «Continuar» (`onClick` y clic central vía `onAuxClick` con `button === 1`, mismo handler; lo pendiente y el pedido en lotes separados de como máximo 50, síncrono, sin `preventDefault` ni retrasar `wa.me`). «Abrir en pestaña nueva» desde el menú contextual del navegador no dispara eventos en la página: ese pedido no se cuenta. El payload es `{ events: [{ type, productId }] }` (el conteo se expande en entradas; sin cookies, ids persistentes, user-agent ni logs de cliente). `product_view` se deduplica por producto y sesión de pestaña con `sessionStorage` (`tucatalogo:stats:viewed:<productId>`); si `sessionStorage` no existe o lanza, se deduplica solo en memoria de la página. Fire-and-forget: sin `sendBeacon`, si devuelve `false` o lanza, el lote se descarta sin reintentos ni errores visibles; el carrito, el toast y la apertura de WhatsApp no dependen de la analítica. `app/routes/store-events.ts` (`POST /store-events`) resuelve la tienda por Host o `?siteId` dev/local, lee el cuerpo como JSON sea cual sea el content-type con un tope de 16 KB (`STORE_EVENTS_MAX_BODY_BYTES`: rechaza por `content-length` declarado o al superar el tope leyendo el stream, sin parsear), valida con `statsEventBatchSchema` y llama `sendPublicStatsEvents` (204 `no-store`); sin tienda → 404, otro método → 405 (`allow: POST`), cuerpo inválido o > 50 → 400, 400/404 del API → mismo código (el API rechaza el lote entero si incluye un producto borrado; el cliente no reintenta), 503 del API o fallo de binding/transporte → 503 + log, otro error → 502 + log; envelope `{error:{code,message,requestId?}}` con copy del mapa único de `@tucatalogo/shared` (`resolveErrorCopy`; `METHOD_NOT_ALLOWED` con copy fija propia y `BAD_GATEWAY` con la genérica del mapa, porque no existen en él) y logs sin el lote. Los helpers de error (`NO_STORE_HEADERS`, `statusFromThrown`, `requestIdFromThrown`, `errorCodeForStatus`) se comparten con `/cart-check` en `app/lib/resource-route.server.ts`.

## Entorno local

`wrangler.jsonc` (local): `ENVIRONMENT=local`, `APP_DOMAIN=localhost`,
`API_INTERNAL_URL=http://127.0.0.1:9797`, `MEDIA_BASE_URL=http://127.0.0.1:9797/media`.
`.dev.vars` replica esos valores.

```bash
pnpm dev:api          # API en 127.0.0.1:9797
pnpm dev:web          # web en http://localhost:5173
pnpm --filter @tucatalogo/web test
pnpm --filter @tucatalogo/web typecheck
pnpm --filter @tucatalogo/web build
```

- Tienda: `http://{slug}.localhost:5173` o `http://localhost:5173/?siteId={slug}`.
- Sin tienda, el host devuelve 404 controlado (no 500). `/health` responde 200.
- Para QA visual no hay datos mock en el código: la tienda se crea con el flujo
  real (`/auth/store/signup/otp` → OTP en el log del API con
  `EMAIL_DRIVER=console` → `/auth/store/signup`), se inicia sesión con
  `/auth/store/login` + `x-store-slug` y el contenido se sube por `/panel/*`.
