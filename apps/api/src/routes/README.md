# Contrato del API (F2 – negocio)

API interno de Hono sobre Cloudflare Workers. **No tiene ruta pública**: solo se
consume por service binding desde `web`, `commercial` y `console`, a través de
`packages/api-client`.

- `AppType` (en `src/app.ts`) incluye **todas** las rutas: auth de los dos
  reinos, `/panel/*`, `/public/*`, `/console/*` y `/media/*`. Hono RPC lo usa
  como contrato tipado.
- Envelope de error único:

  ```json
  {
    "error": {
      "code": "VALIDATION_ERROR",
      "message": "Mensaje en español para el usuario.",
      "reason": "SUBCODIGO_ESTABLE",
      "details": [{ "path": "slug", "message": "No disponible" }],
      "requestId": "uuid"
    }
  }
  ```

  `reason` es opcional; `details` solo en validación. Códigos: `VALIDATION_ERROR`
  (400), `UNAUTHORIZED` (401), `FORBIDDEN` (403), `NOT_FOUND` (404), `CONFLICT`
  (409), `GONE` (410), `RATE_LIMITED` (429, con `Retry-After`), `INTERNAL` (500),
  `STORAGE_ERROR` (502, fallo de R2) y `SERVICE_UNAVAILABLE` (503).

## Cabeceras y cookies (obligatorio)

| Cabecera | Cuándo | Notas |
| --- | --- | --- |
| `cookie` | Siempre que el navegador tenga sesión | Se reenvía **tal cual**. El API emite `Set-Cookie` host-only con prefijo `store` / `console`. |
| `x-store-slug` | Todo `/panel/*` y `/auth/store/{login,session,password/forgot,password/reset}` | Slug resuelto del `Host` (o `?siteId` en dev/local) **en el servidor**. El worker debe sobrescribir cualquier valor del navegador. El API nunca acepta `storeId` del body ni del query. |
| `x-client-ip` | Opcional | IP real del cliente para rate limit y `session.ip_address`. Se guarda hasheada. |

Al devolver la respuesta del API al navegador, copiar **todos** los `Set-Cookie`
sin reescribir host ni `Domain`:

```ts
const apiResponse = await api(request);
const response = new Response(apiResponse.body, apiResponse);
for (const cookie of apiResponse.getSetCookie()) response.headers.append("set-cookie", cookie);
return response;
```

`packages/api-client` expone `copyApiSetCookies(from, to)` para eso.

## Media

- `MEDIA_BASE_URL` (sin barra final) es la **única** fuente de URLs:
  `<MEDIA_BASE_URL>/<key>`. Falta o mal formada → 503 `MEDIA_BASE_URL_MISSING`.
- Keys: `stores/<storeId>/...` (productos, hero, logo y favicons). Son inmutables
  y se sirven con `Cache-Control: public, max-age=31536000, immutable` y
  `Content-Type` acorde al formato (`image/webp` o `image/png`).
- Entrada (ambos formatos validados por magic bytes, no por cabecera):
  - WebP real (`image/webp`), **≤ 2 MB** por objeto:
    - Logo y full de producto/hero: ancho ≤ 1600 px.
    - Thumb de producto: ancho ≤ 600 px.
    - Topes: 8 imágenes por producto, 10 slides por hero.
  - PNG real (`image/png`) para favicons derivados del logo:
    - `favicon` (obligatorio con el logo): exactamente **32×32 px**, **≤ 64 KB**.
    - `appleTouchIcon` (opcional): exactamente **180×180 px**, **≤ 256 KB**.
- Un fallo de R2 al subir o borrar es `502 STORAGE_ERROR` y **no** se escribe D1.
- `GET /media/*` solo existe en `local`/`development` (sirve keys bajo `stores/`
  para `MEDIA_BASE_URL=http://127.0.0.1:9797/media`). En producción → 404.

---

## Público (`/public/:slug/*`, solo servidor)

`store` suspendida, eliminada o inexistente → **404 idéntico**; no se revela el
motivo. Solo se exponen productos vivos (`is_active = 1 AND is_deleted = 0`);
`POST /public/:slug/products/status` lee también ocultos y borrados para
responder `inactive`/`deleted` únicamente con `{ id, status }`, sin datos del
producto.

| Método | Ruta | Respuesta 200 |
| --- | --- | --- |
| GET | `/public/:slug/store` | `PublicStore` |
| GET | `/public/:slug/links` | `{ items: PublicStoreLink[] }` (ordenados por `sortOrder`, empates por `createdAt`) |
| GET | `/public/:slug/hero` | `{ items: PublicHeroSlide[] }` (solo activos, ordenados) |
| GET | `/public/:slug/products?category=<slug>&q=<texto>&maxPrice=<entero>&page=<n>` | `{ items, page, pageSize: 24, total, hasMore }` |
| POST | `/public/:slug/products/status` | `{ ids: string[] }` (1..100) → `{ items: PublicProductStatusItem[] }` |
| GET | `/public/:slug/products/:productSlug` | `PublicProductDetail` |
| GET | `/public/:slug/sitemap` | `{ categories: [{ slug, updatedAt }], products: [{ slug, updatedAt }] }` |
| POST | `/public/:slug/events` | `{ events: [{ type, productId }] }` (1..50) → **202** `{ ok: true }` |

### Eventos de estadísticas (E06, issue #153)

`POST /public/:slug/events` recibe lotes anónimos del storefront (los envía la
resource route same-origin de `web`, #154, con `sendPublicStatsEvents`).
`type` ∈ `product_view | add_to_cart | whatsapp_order`.

- `storeId` siempre del slug resuelto; el body es `strictObject` (un `storeId`
  o cualquier campo extra → 400).
- Todo o nada: si algún `productId` no existe, es de otra tienda o está borrado
  → 400 `VALIDATION_ERROR` sin escribir nada. La validación es **una** consulta
  D1 por lote filtrada por `store_id`. Los productos inactivos se aceptan.
- Pre-agregado: un data point de Analytics Engine por (producto, evento):
  `{ indexes: [storeId], blobs: [productId, type], doubles: [conteo] }`. Nada
  de IP, cookies, user-agent, email ni ids de usuario.
- Lote > 50, body no JSON o inválido → 400; tienda no activa → 404 uniforme;
  sin binding `STATS_EVENTS` → 503 + log.

El cron horario (`scheduled` en `src/index.ts`, `services/stats-aggregate.ts`)
lleva esos eventos a `product_stats_daily`; detalle en `apps/api/AGENTS.md` y
`docs/runbook.md` §13.

```ts
PublicStore = {
  slug, name, themeId,
  address: string | null, phone: string | null, bio: string | null,
  colorModeDefault: "light" | "dark",
  currency: "USD" | "EUR" | "COP" | "VES" | "ARS",
  whatsappNumber: string | null,
  whatsappMessageTemplate: string | null,
  logoUrl: string | null,
  faviconUrl: string | null,
  appleTouchIconUrl: string | null,
  updatedAt: string // ISO
}

PublicStoreLink = { id, label, url, sortOrder }

PublicHeroSlide = {
  id, title, subtitle, ctaLabel, ctaUrl,
  sortOrder, desktopUrl, mobileUrl
}

PublicProductCard = {
  id, name, slug, priceMinor, currency,
  categorySlug: string | null, sortOrder,
  image: MediaImage | null,
  whatsappUrl: string | null
}

PublicProductStatusItem =
  | { id, status: "active", name, priceMinor, currency, image: MediaImage | null }
  | { id, status: "inactive" }
  | { id, status: "deleted" }

PublicProductDetail = {
  id, name, slug, description,
  priceMinor, currency,
  category: { id, name, slug } | null,
  sortOrder, images: MediaImage[], whatsappUrl: string | null,
  updatedAt
}

MediaImage = { id, alt, width, height, sortOrder, fullUrl, thumbUrl }
```

- `maxPrice` es un entero en la **unidad mínima** de la moneda de la tienda
  (`0..100_000_000`, sin conversión ni moneda hardcodeada). Filtra de forma
  inclusiva `price_minor <= maxPrice`, se combina con `category`/`q`/`page`
  usando AND y se aplica **antes** de paginar: `total`, `page` y `hasMore`
  reflejan el subconjunto filtrado. `?maxPrice=` vacío se trata como ausente.
  Solo existe en `/catalogo`; la home no lo aplica.

Errores propios: `404 CATEGORY_NOT_FOUND` si `?category=` no existe;
`400 VALIDATION_ERROR` con `details` si `page`, `q` o `maxPrice` no son
válidos (`maxPrice` fuera de rango, no entero o no numérico), o si el body de
`POST /public/:slug/products/status` (`{ ids }`) está vacío, supera el tope de
100 ids o incluye campos desconocidos.

- `POST /public/:slug/products/status` deduplica los `ids` conservando el orden
  de primera aparición y solo devuelve datos frescos para productos `active` de
  la tienda resuelta. Un producto oculto (`inactive`) o borrado/inexistente/de
  otra tienda (`deleted`) responde únicamente `{ id, status }` sin revelar
  pertenencia. Tienda inexistente, suspendida o eliminada → `404` idéntico.

---

## Panel del dueño (`/panel/*`)

Sesión del reino **tienda** + `x-store-slug`. `requireStoreSession` relee la
membresía fresca de `store_members` en cada petición (cualquier miembro:
`owner`, `editor`, `reader`; sin membresía → `403 STORE_MISMATCH`; invariante
`role='owner'` ≠ `store.owner_id` → `500` sin fallback) y cada endpoint aplica
`requirePermission(module, action)` según la matriz compartida (`403
ROLE_FORBIDDEN` si el rol no tiene permiso). Suspender **no** cierra el panel:
`GET /panel/store` (exige `settings:read`, `editor` y `owner`) sigue
devolviendo `status`, `suspendedBy` y `suspendedReason` para el banner.

### Tienda

| Método | Ruta | Entrada | Respuesta |
| --- | --- | --- | --- |
| GET | `/panel/store` | — (`settings:read`) | `PanelStore` |
| PATCH | `/panel/store` | `{ name?, themeId?, address?: string\|null, phone?: string\|null, bio?: string\|null, colorModeDefault?, currency?, whatsappNumber?: string\|null, whatsappMessageTemplate?: string\|null }` (objeto estricto, `settings:write`) | `PanelStore` |
| POST | `/panel/store/logo` | multipart `logo` (WebP ≤ 2 MB, ancho ≤ 1600 px) + `favicon` (PNG 32×32 ≤ 64 KB) + `appleTouchIcon?` (PNG 180×180 ≤ 256 KB) (`logo:write`) | `201 { logoKey, logoUrl, faviconKey, faviconUrl, appleTouchIconKey, appleTouchIconUrl }` |
| DELETE | `/panel/store/logo` | — (`logo:write`) | `PanelStore` |
| POST | `/panel/store/suspend` | `{ reason? }` (`store_status:write`) | `PanelStore` |
| POST | `/panel/store/reactivate` | — (`store_status:write`) | `PanelStore` |
| DELETE | `/panel/store` | `{ password, confirmSlug }` (`store_delete:write`) | `204` |

```ts
PanelStore = {
  id, slug, name,
  status: "pending" | "active" | "suspended",
  suspendedBy: "owner" | "admin" | null,
  suspendedReason: string | null,
  suspendedAt: string | null,
  themeId,
  address: string | null, phone: string | null, bio: string | null,
  colorModeDefault, currency,
  whatsappNumber, whatsappMessageTemplate,
  logoKey, logoUrl,
  faviconKey, faviconUrl,
  appleTouchIconKey, appleTouchIconUrl,
  plan,
  owner: { id, email, name },
  role?: "owner" | "editor" | "reader",
  createdAt, updatedAt
}
```

Reglas:

- `PATCH` valida tema (400 `THEME_UNAVAILABLE`) y moneda; `whatsappNumber: null`
  oculta el botón de forma explícita; `address` (≤ 160), `bio` (≤ 300) y
  `phone` (≤ 30, 6..30 con dígitos, `+`, espacios, `-`, `(`, `)`) se normalizan:
  vacío o solo espacios guarda `null`. `primaryColor` y campos desconocidos se
  rechazan con `400 VALIDATION_ERROR` (objeto estricto).
- El dueño solo reactiva si `suspendedBy = "owner"`; si es `"admin"` → `403
  STORE_SUSPENDED_BY_ADMIN` (igual al intentar suspender).
- `POST /panel/store/logo` exige `logo` y `favicon`; `appleTouchIcon` es opcional
  (omitido, string vacío o `File` con `size === 0` se tratan como ausente y
  guardan `null`). Al subir se borran los objetos previos en R2 y `DELETE
  /panel/store/logo` elimina logo y favicons de R2 y limpia las tres columnas.
- `DELETE` reautentica con Better Auth (`verifyPassword`, sin crear sesión),
  exige permiso `store_delete:write` (solo `owner`), valida el slug exacto
  (`400 CONFIRM_SLUG_MISMATCH`) y el `owner` en D1, borra **R2 primero** y
  después ejecuta el batch atómico en D1 según `PLAN.md` §6.13 (incluidos todos
  los miembros e invitaciones derivados por subconsulta viva). Si R2 falla →
  `502` y D1 queda intacto (ver `docs/adr/0005-roles-por-tienda.md`).

### Enlaces de la tienda (home linktree)

`GET` exige `links:read`; mutaciones exigen `links:write`.

| Método | Ruta | Entrada | Respuesta |
| --- | --- | --- | --- |
| GET | `/panel/links` | — | `{ items: PanelStoreLink[], limit: 10 }` |
| POST | `/panel/links` | `{ label, url, sortOrder? }` | `201 PanelStoreLink` |
| PATCH | `/panel/links/reorder` | `{ ids: string[] }` | `{ items, limit }` |
| PATCH | `/panel/links/:id` | `{ label?, url? }` | `PanelStoreLink` |
| DELETE | `/panel/links/:id` | — | `204` |

- `label` 1..40; `url` 1..500: `http://`/`https://` absoluta o ruta interna
  `/...` (nunca `//`); se rechazan `javascript:`, `data:`, `mailto:` y texto sin
  esquema (`400 VALIDATION_ERROR`).
- Sin `sortOrder` se añade al final (`0` el primero). Tope 10 enlaces →
  `400 LINK_LIMIT_REACHED` sin insertar.
- `reorder` exige el conjunto exacto de ids de la tienda (`400
  REORDER_MISMATCH`). Enlace ajeno o inexistente → `404` sin revelar si existe
  en otra tienda.
- `DELETE /panel/store` y `DELETE /console/stores/:id` borran los `store_link`
  en el mismo batch de D1 antes de `store`.

### Estadísticas (E06, issue #152)

Exige `dashboard:read` (owner, editor y reader). Lee solo D1
(`product_stats_daily`), que alimenta el cron horario de #153 (ver *Eventos de
estadísticas*).

| Método | Ruta | Entrada | Respuesta |
| --- | --- | --- | --- |
| GET | `/panel/stats?period=7d\|30d` | — | `PanelStats` |

```ts
PanelStats = {
  period: "7d" | "30d",
  from, to,                       // días UTC "YYYY-MM-DD", inclusivos; to = hoy
  totals: { productViews, addToCart, whatsappOrders },
  previousTotals: { ... },        // periodo anterior de igual longitud
  daily: [{ date, productViews, addToCart, whatsappOrders }], // un día por día del periodo, 0 sin datos
  topProducts: [{ productId, name, slug, thumbUrl: string | null, productViews, addToCart, whatsappOrders }]
}
```

- `period` es obligatorio: ausente, vacío, inválido o con parámetros extra
  (p. ej. `storeId`) → `400 VALIDATION_ERROR`. La tienda sale de la sesión.
- `topProducts`: máx. 5, solo productos con actividad y sin borrado lógico,
  orden por vistas desc y desempate estable (añadidos, pedidos, id).
  `thumbUrl` es la miniatura de la primera imagen o `null` (sin placeholder).
- Los totales incluyen productos ya borrados lógicamente (la actividad ocurrió).
  Los agregados caen en cascada al borrar el producto o la tienda.

### Productos

`GET` exige `products:read`; mutaciones (incluidas imágenes y estado) exigen `products:write`.

| Método | Ruta | Entrada | Respuesta |
| --- | --- | --- | --- |
| GET | `/panel/products?q=&category=<id>&status=active\|inactive\|all&page=` | — | `{ items, page, pageSize: 20, total, hasMore }` |
| POST | `/panel/products` | `ProductCreate` | `201 PanelProduct` |
| GET | `/panel/products/:id` | — | `PanelProduct` |
| PATCH | `/panel/products/:id` | `ProductUpdate` | `PanelProduct` |
| DELETE | `/panel/products/:id` | — | `204` (lógico, `is_deleted = 1`) |
| PATCH | `/panel/products/:id/status` | `{ isActive }` | `PanelProduct` |
| PATCH | `/panel/products/reorder` | `{ ids: string[] }` | `204` |
| POST | `/panel/products/:id/images` | multipart `full`, `thumb`, `alt`, `width?`, `height?` | `201 MediaImage` |
| PATCH | `/panel/products/:id/images/:imageId` | `{ alt?, sortOrder? }` | `MediaImage` |
| DELETE | `/panel/products/:id/images/:imageId` | — | `204` |
| PATCH | `/panel/products/:id/images/order` | `{ ids: string[] }` | `PanelProduct` |

```ts
ProductCreate = {
  name, slug,
  description?: string | null,
  priceMinor: number,            // entero ≥ 0, unidad mínima
  categoryId?: string | null,
  isActive?: boolean,            // por defecto true
  sortOrder?: number             // por defecto al final
}

ProductUpdate = { name?, slug?, description?, priceMinor?, categoryId?, sortOrder? }
```

- `priceMinor` va en la moneda de la tienda (no se convierte).
- `reorder` y `images/order` exigen el conjunto exacto de ids de la tienda o del
  producto; si no → `400 REORDER_MISMATCH`.
- `width`/`height` del multipart son opcionales y, si llegan, deben coincidir
  con el full real; el servidor guarda las dimensiones leídas del WebP.
- `DELETE product` es lógico: imágenes y objetos R2 se conservan hasta el hard
  delete de la tienda.

### Categorías

`GET` exige `categories:read`; mutaciones exigen `categories:write`.

| Método | Ruta | Entrada | Respuesta |
| --- | --- | --- | --- |
| GET | `/panel/categories` | — | `{ items: PanelCategory[] }` |
| POST | `/panel/categories` | `{ name, slug, sortOrder? }` | `201 PanelCategory` |
| PATCH | `/panel/categories/:id` | `{ name?, slug?, sortOrder? }` | `PanelCategory` |
| DELETE | `/panel/categories/:id` | — | `204` |

`slug` único por tienda (`409 CATEGORY_SLUG_TAKEN`). Borrar deja los productos
con `category_id = NULL` (`PanelCategory.productCount` cuenta productos vivos).

### Hero

`GET` exige `hero:read`; mutaciones exigen `hero:write`.

| Método | Ruta | Entrada | Respuesta |
| --- | --- | --- | --- |
| GET | `/panel/hero` | — | `{ items: PanelHeroSlide[], limit: 10 }` |
| POST | `/panel/hero` | multipart `desktop`, `mobile`, `title?`, `subtitle?`, `ctaLabel?`, `ctaUrl?`, `isActive?`, `sortOrder?` | `201 PanelHeroSlide` |
| PATCH | `/panel/hero/:id` | `{ title?, subtitle?, ctaLabel?, ctaUrl?, isActive?, sortOrder? }` | `PanelHeroSlide` |
| DELETE | `/panel/hero/:id` | — | `204` |
| PATCH | `/panel/hero/reorder` | `{ ids: string[] }` | `{ items, limit }` |
| POST | `/panel/hero/:id/images` | multipart `desktop`, `mobile` | `PanelHeroSlide` |

- Crear exige las dos imágenes en el mismo multipart: `hero_slide` no acepta
  keys vacías y no se admiten placeholders.
- `ctaUrl` solo admite `https://…` o una ruta relativa `/…`. `ctaLabel` y
  `ctaUrl` van juntos o ambos `null` (`400 HERO_CTA_INCOMPLETE`).
- Tope de 10 slides (`400 HERO_LIMIT_REACHED`). Borrar elimina la fila **y** los
  dos objetos de R2.

### Miembros e invitaciones

`GET` exige `members:read` (solo `owner`); mutaciones exigen `members:write`
(solo `owner`). `editor` y `reader` reciben `403 ROLE_FORBIDDEN`.

| Método | Ruta | Entrada | Respuesta |
| --- | --- | --- | --- |
| GET | `/panel/members` | — | `{ members: PanelMember[], invitations: PanelInvitation[] }` (`members` ordenado con `owner` primero; `invitations` solo `pending` vigentes con `expires_at > now`, sin `tokenHash`) |
| POST | `/panel/members/invite` | `{ email, role: "editor" \| "reader" }` | `201 PanelInvitation` (envía enlace de 48 h y un solo uso) |
| POST | `/panel/members/invitations/:id/resend` | — | `201 PanelInvitation` (revoca la anterior y emite nuevo token con 48 h) |
| DELETE | `/panel/members/invitations/:id` | — | `204` si `pending` vigente (marca `revoked`); `410 GONE` (`INVITATION_EXPIRED`) si vencida |
| PATCH | `/panel/members/:id` | `{ role: "editor" \| "reader" }` | `PanelMember` |
| DELETE | `/panel/members/:id` | — | `200 { ok: true, removedMemberId }` |

- **Sin tope de miembros**: no hay límite de seats.
- Email normalizado a minúsculas/trim; el correo es agnóstico entre tiendas
  (se permite invitar, reenviar y aceptar un correo que ya exista en otra
  tienda, creando una cuenta `store_users` independiente acotada al `store_id`
  de la tienda invitante). Si ya es miembro de esta tienda → `409
  ALREADY_STORE_MEMBER`. Ver
  [`docs/adr/0006-correo-agnostico-entre-tiendas.md`](../../../../docs/adr/0006-correo-agnostico-entre-tiendas.md).
- Reenviar o volver a invitar un email con invitación `pending` revoca la
  anterior y crea una nueva con token nuevo (guardado con hash HMAC-SHA256) y
  48 h nuevas.
- `DELETE /panel/members/invitations/:id`: `pending` vigente → `204` (marca
  `revoked`); `pending` vencida → `410 GONE` `INVITATION_EXPIRED` (la marca
  `expired`); `accepted` → `409 INVITATION_ALREADY_USED`; `revoked` → `409
  INVITATION_REVOKED`; inexistente/ajena → `404 INVITATION_NOT_FOUND`; `:id`
  malformado → `400 VALIDATION_ERROR`.
- El `owner` es inmutable (`403 OWNER_ROLE_IMMUTABLE` al intentar cambiar su rol
  o expulsarlo) y no se puede invitar con rol `owner`.
- Expulsar borra en un único batch atómico `store_members`, `store_sessions`,
  `store_accounts`, `store_verifications` y `store_users` (cero cuentas
  huérfanas; las cookies del expulsado dejan de valer en el siguiente request).

---

## Console (`/console/*`)

Sesión del reino **admin** con 2FA completado. Una cookie de tienda devuelve
`401`; una sesión admin sin 2FA devuelve `403 TWO_FACTOR_REQUIRED`. Solo
metadatos: no hay endpoints de productos ni imágenes editables.

| Método | Ruta | Entrada | Respuesta |
| --- | --- | --- | --- |
| GET | `/console/stores?q=&status=&page=` | — | `{ items, page, pageSize: 20, total, hasMore }` |
| GET | `/console/stores/:id` | — | `ConsoleStoreDetail` |
| POST | `/console/stores/:id/suspend` | `{ reason }` (obligatorio) | `ConsoleStoreDetail` |
| POST | `/console/stores/:id/reactivate` | — | `ConsoleStoreDetail` |
| DELETE | `/console/stores/:id` | `{ confirmSlug }` | `204` |
| GET | `/console/audit?storeId=&action=&page=` | — | `{ items, page, pageSize: 20, total, hasMore }` |

- `q` busca por slug, nombre o email del dueño. `status` filtra por
  `pending|active|suspended`.
- `ConsoleStoreDetail` = datos de lista + `suspendedReason`, `themeId`,
  `colorModeDefault`, `currency`, `plan`, `whatsappNumber`, `owner`,
  `productCount`, `categoryCount`, `slideCount`, `imageCount` (sin
  `primaryColor`).
- Suspender exige motivo; es idempotente (actualiza motivo y audita). Reactivar
  siempre está permitido.
- Eliminar exige el slug exacto, reutiliza el hard delete (valida el `owner` en
  D1, borra R2 primero y luego ejecuta el batch atómico de `PLAN.md` §6.13 para
  la tienda, sus invitaciones y todos sus miembros) y responde `502` si R2
  falla, sin tocar D1 (ver `docs/adr/0005-roles-por-tienda.md`).
- `audit` es solo lectura y devuelve `metadata` como objeto JSON (o `null`).

---

## Auth

Los contratos de `/auth/store/*` y `/auth/console/*` están documentados en
`apps/api/src/auth/README.md`. `packages/api-client` expone las funciones de
dominio (`loginStore`, `readStoreSession`, `logoutStore`, `initConsole`,
`loginConsole`, `verifyConsoleTwoFactor`, …) que reenvían cookie y
`x-store-slug` y devuelven los `setCookies` para relay.

## Uso desde un loader (ejemplo)

```ts
const api = createApiClient({ API: env.API });

const store = await getPublicStore(api, slug);         // service binding
const hero = await getPublicHero(api, slug);

const session = await readStoreSession(api, {
  storeSlug: slug,
  cookie: request.headers.get("cookie") ?? undefined,
  clientIp: request.headers.get("cf-connecting-ip") ?? undefined,
});
// session.setCookies → copiar a la respuesta del navegador
```
