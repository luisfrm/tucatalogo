# `@tucatalogo/web`

Storefront público por subdominio y `/panel-admin` del dueño, en un solo worker
React Router v8 (framework mode) sobre Cloudflare Workers con service binding
hacia `apps/api`.

## Rutas

| Ruta | Contenido |
| --- | --- |
| `/` | Home tipo linktree sin chrome del storefront: logo (si hay), nombre, bio (`store.bio`, si hay) y botones-enlace apilados en orden de `sortOrder`; landmark `<main>` de pantalla fija (`h-dvh max-h-dvh overflow-hidden`, #28) con el gradiente `--bg-home` a pantalla completa y el bloque `max-w-md` centrado horizontalmente y alineado arriba (sin centrado vertical, tipo Linktree, #26) (sin header, footer, barra de contacto ni toggle de modo; sin scroll vertical ni horizontal y el contenido que excede la pantalla queda recortado); externas con `noopener noreferrer`, internas conservan `?siteId` en dev/local |
| `/catalogo` | Única página de catálogo (layout vitrina): barra de contacto si hay dirección/teléfono, sidebar sticky de filtros ≥1024px, modal de filtros en móvil (`ResponsiveModal` de `@tucatalogo/ui`: bottom sheet de 90dvh con drag-to-close), búsqueda, orden y paginación de 24; filtrar/ordenar/buscar/limpiar conserva la posición de scroll (la paginación sí sube al inicio) |
| `/catalogo?category=&q=&maxPrice=&sort=&page=` | Catálogo con filtros por query GET (compartible, conserva `?siteId` en dev/local); `maxPrice` en unidad mínima; `sort` = `default`, `price-asc`, `price-desc` |
| `/productos` | Redirección permanente 301 a `/catalogo` conservando la query |
| `/producto/:slug` | Ficha: galería, precio con la moneda de la tienda, descripción, WhatsApp |
| `/color-mode` | Resource route (POST) que persiste la cookie `color_mode` y redirige |
| `/sitemap.xml` | Sitemap por tienda: `/`, `/catalogo`, `/catalogo?category=<slug>` y `/producto/<slug>` |
| `/robots.txt` | `Disallow: /` fuera de producción; sitemap en producción |
| `/panel-admin` | Panel del dueño (login/CRUD/settings); `/panel-admin/enlaces` gestiona los enlaces de la home y settings incluye la bio y Dirección/Teléfono opcionales del contacto |
| `/health` | Smoke del worker (no resuelve tienda) |

El layout de referencia es el **layout vitrina** (`layouts/vitrina/*.html`), combinable con cualquier tema; los HTML solo documentan estructura y no se sirven. El shell vitrina (barra de contacto, header y footer) envuelve `/catalogo` y `/producto`; la home `/` es la excepción sin shell (#17).

### Filtro `Precio máximo` (`/catalogo`)

- Campo numérico (`min=0`, `step=0.01`, `inputMode="decimal"`) en el sidebar de
  escritorio y dentro del modal móvil (borrador + `Aplicar`, `Limpiar` vacía
  el borrador sin tocar la URL), con la etiqueta `Precio máximo (<MONEDA>)`.
- El usuario escribe en unidades de la moneda de la tienda y la URL lleva
  `?maxPrice=` en **unidad mínima** (`42` → `4200`, `38.5` → `3850`), calculado
  con `CURRENCY_MINOR_EXPONENT` sin errores de coma flotante
  (`lib/catalog-filters.ts`: `majorToMinor`/`minorToMajorInput`). El API filtra
  de forma inclusiva `priceMinor <= maxPrice` antes de paginar.
- Saneo en el frontend (`lib/urls.ts: parseMaxPriceParam`): `maxPrice=` vacío,
  negativo, decimal, no numérico o > `100_000_000` se descarta y no se reenvía
  al API; el catálogo responde 200 sin filtro de precio (nunca 500). El valor
  aplicado se refleja en el campo al cargar.
- El input lleva `max` derivado del tope en la moneda de la tienda
  (`MAX_PRICE_MINOR / 10**CURRENCY_MINOR_EXPONENT[moneda]`). Al aplicar, un
  valor no vacío e inválido (negativo, más decimales de los permitidos o sobre
  el tope) muestra un error accesible con `aria-invalid`, `aria-describedby` y
  `role="alert"` junto al input, con mensaje que distingue rango y decimales
  (`entre 0 y 1 000 000, máximo 2 decimales` según la moneda), y **no** navega
  ni borra en silencio el filtro; vaciar el campo y aplicar sí lo quita. El
  error se limpia en cuanto cambia la URL del catálogo (categoría, búsqueda,
  precio…), tanto en el sidebar de escritorio como en el modal móvil.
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
  (2 si además hay categoría). Paginación, orden, enlaces de categoría, chips,
  buscador global, canonical y `Limpiar` conservan o quitan `maxPrice` según
  corresponda; `/productos` y `/` lo conservan en el redirect.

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
  con el primario del **tema** de la tienda (`getTheme(themeId).defaultPrimaryColor`;
  sin sesión, `PANEL_BASE_ACCENT`) y `<html data-surface="panel-admin">`, sin
  `data-theme` ni fuentes decorativas. Todas las rutas del panel (incluida
  `/panel-admin/settings`) comparten la misma base neutra.
- `/panel-admin/settings` no tiene selector de color: el tema se elige con el
  componente reutilizable `ThemeSelector`/`ThemePreview` de `@tucatalogo/ui`
  (radios accesibles, preview aislado por tarjeta con `data-theme`/
  `data-color-mode` e `isolation: isolate`); el action escribe `themeId` y no
  envía `primaryColor` al API. La página no inyecta CSS global de los 5 temas ni
  `@font-face` decorativas: cada preview declara sus variables y fuentes dentro
  de su contenedor.
- Modo oscuro: cookie host-only `color_mode` (sin `Domain`), leída en el loader.
  El POST de `/color-mode` responde 303 con `Set-Cookie`; el HTML siguiente ya
  sale en el modo correcto (sin FOUC ni `useEffect`), incluido el gradiente
  `--bg-home` de la home linktree (ExtraVar por tema y modo del emisor).
- La home linktree resuelve los enlaces con `listPublicStoreLinks` y los pinta
  con `Linktree` (`app/components/linktree.tsx`): logo/nombre/bio sin
  placeholders cuando faltan datos y botones `w-full`; `app/lib/home.ts`
  descarta esquemas peligrosos (`javascript:`, `data:`, `mailto:`, `//`, `/\`)
  y conserva `?siteId` en rutas internas durante dev/local. El `<main>` de la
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

## Datos y errores

- Todo dato viene de `packages/api-client` en loaders/actions/resource routes.
  El navegador nunca llama al API.
- Sin configuración (`ENVIRONMENT`, `APP_DOMAIN`, `API`/`API_INTERNAL_URL`) →
  503 + log; fallo del API → 502; validación propia → 400.
- `packages/api-client` transporta HTML ya formateado (precios) para no cargar
  Zod en el cliente.
- `?category=` inexistente devuelve `404 CATEGORY_NOT_FOUND` en el API; el
  catálogo lo muestra como estado vacío `Esa categoría no existe` (200) para no
  romper la navegación.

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
