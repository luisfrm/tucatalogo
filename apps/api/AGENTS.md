# apps/api — reglas

Hono sobre Workers. ÚNICO worker con acceso a D1 y R2. Sin ruta pública (invariante en `AGENTS.md`).

## Arquitectura
- Capas estrictas **Route > Service > Repository**:
  - `routes/`: HTTP, Zod de entrada y salida, status, envelope de error, `requestId`.
  - `services/`: reglas de negocio y permisos. **No importan Drizzle.**
  - `repositories/`: Drizzle/D1 y R2.
- El `storeId` lo resuelve el servidor (sesión o slug del `Host`); invariante en `AGENTS.md`.
- Envelope de error único: `{ error: { code, message, details?, requestId } }`.

## Endpoints (detalle en PLAN.md §8.2)
- Auth tienda: slug-check, signup/otp, signup (correo agnóstico entre tiendas; crea `store_users` con `store_id` + tienda + membresía `owner` tras verificar el OTP), login (exige `x-store-slug` y membresía en `store_members`; `401` si el correo/contraseña no existe en esa tienda), logout, session, password forgot/reset (exigen `x-store-slug`, acotan `store_users` y `store_verifications` al `storeId` resuelto y `forgot` verifica membresía activa en `store_members`), invitations/preview e invitations/accept (48 h, un solo uso; admite correos ya usados en otras tiendas y solo bloquea `409 ALREADY_STORE_MEMBER` en la misma tienda; crea cuenta independiente + membresía sin sesión).
- Auth console: init, login, 2fa/verify, 2fa/setup, logout, session, password forgot/reset.
- Panel (sesión `store` con membresía fresca y matriz de roles en `requirePermission`): store (GET/PATCH con `settings`; contacto y bio incluidos, `primaryColor` fuera del contrato), logo (`logo`), suspend/reactivate (`store_status`), DELETE store (`store_delete`), links (CRUD + reorder, tope 10, `links`), products (+status, images, reorder, `products`), categories (`categories`), hero (+reorder, `hero`), members (listar/invitar/reenviar/revocar/cambiar rol `editor`↔`reader`/expulsar con limpieza atómica de `store_users`, solo `owner`, `members`, sin tope), stats (`GET /panel/stats?period=7d|30d`, `dashboard` read: owner, editor y reader; lee solo D1 `product_stats_daily`, días UTC). Denegado por rol → `403 ROLE_FORBIDDEN`; sin membresía o tienda ajena → `403 STORE_MISMATCH`. Invariante `role='owner'` ↔ `store.owner_id` → `500` sin fallback si diverge.
- Público (solo servidor): `/public/:slug/store|links|hero|products|products/status|products/:productSlug|categories|sitemap`. Solo `is_active = 1 AND is_deleted = 0` y tiendas `active` (`products/status` expone además `inactive` y `deleted` solo con `{ id, status }`, sin filtrar otra tienda).
- Eventos (E06, #153): `POST /public/:slug/events` (`statsEventBatchSchema`, máx. 50) → 202 `{ ok: true }`. `storeId` del slug; todo o nada (un producto inexistente, de otra tienda o borrado → 400 sin escribir; una sola consulta D1 por lote); pre-agrega un data point de Analytics Engine por (producto, evento): `indexes: [storeId]`, `blobs: [productId, tipo]`, `doubles: [conteo]`. Sin IP, cookies, user-agent ni email. Sin binding `STATS_EVENTS` → 503 + log. Sin escrituras D1 por petición.
- Cron (`scheduled`, `0 * * * *`): una consulta a la SQL API de AE (`SUM(_sample_interval * double1)` por tienda, producto, evento y día UTC) y **sobrescribe** ayer y hoy en `product_stats_daily` (UPSERT que fija, idempotente) + purga > 12 meses, en un solo `batch`. Omite pares (tienda, producto) que no existen en D1. Falta de `ANALYTICS_READ_TOKEN`/`ANALYTICS_ACCOUNT_ID`/`ANALYTICS_DATASET`, no-2xx o cuerpo inválido → log + rechaza sin escribir. Excepción aprobada a la regla 7: los datos crudos de AE caducan solos (3 meses); ver `docs/runbook.md` §13.
- Console (sesión admin con 2FA): stores (listado/detalle), suspend, reactivate, delete, audit.
- `/health`: valida env/config, D1 y `MEDIA_BASE_URL`; 503 si algo falta.
- `/media/*`: **solo dev/local**, sirve objetos de R2 para `MEDIA_BASE_URL` local (invariante en `AGENTS.md`). En prod no se monta.

## Auth: dos reinos
- `store` (miembros de tienda: `owner|editor|reader` vía `store_members`) y `console` (admins) son dos instancias Better Auth **separadas**: tablas `store_*` / `admin_*`, secretos `BETTER_AUTH_SECRET_STORE` / `BETTER_AUTH_SECRET_CONSOLE` (solo en api), base paths `/auth/store/*` y `/auth/console/*`. Detalle de roles e invariantes en [`docs/adr/0005-roles-por-tienda.md`](../../docs/adr/0005-roles-por-tienda.md).
- Cookies `HttpOnly`, `Secure`, `SameSite=Lax`, **host-only** con prefijo `store` / `console`. Sin `domain=.tucatalogo.live`, sin sesión compartida. El mismo email puede existir en ambos reinos sin mezclar sesiones.
- Una cookie de un reino nunca abre el otro.

## Registro
- **Nada se persiste antes del OTP.** `signup_intent` guarda solo email, hash del OTP, intentos, expiración, último envío, consumo e `ip_hash`; nunca contraseña, nombre ni slug.
- OTP: 6 caracteres, 10 min, 5 intentos, reenvío a 60 s con tope por hora, un solo uso, comparación en tiempo constante.
- El POST final revalida el slug (ocupado o en cuarentena; el email es agnóstico entre tiendas, E05 [`docs/adr/0006-correo-agnostico-entre-tiendas.md`](../../docs/adr/0006-correo-agnostico-entre-tiendas.md)) y crea `store_users` (con `store_id`) + tienda `active` + membresía `owner` en `store_members` de forma atómica. El OTP no crea sesión: el dueño inicia sesión en `/panel-admin/login` de su host.
- Turnstile en la petición de OTP, verificado en servidor.

## Console
- `/init` **sin token ni secreto en el payload**. En prod lo protege Cloudflare Access (aplicación self-hosted sobre `console.tucatalogo.live/init`; `docs/adr/0002-init-without-token.md`). One-time: si ya hay admin → 410. Rate limit por IP. `audit_log` (`admin.init`). Crea el admin, obliga a enrolar TOTP y muestra los backup codes una vez. No reintroduzcas `INIT_TOKEN`.
- 2FA TOTP obligatorio en toda sesión de console. Backup codes de un solo uso. El reset de contraseña no salta el 2FA.

## Reset y abuso
- Reset por enlace de un solo uso (30 min) vía Resend; misma respuesta exista o no el email. Plantillas en español.
- Rate limits (PLAN.md §7.7) en login, OTP, 2FA, reset y signup. Capa autoritativa en **D1** (`rate_limit_counter`, ventana fija con UPSERT atómico y sujeto hasheado). El Workers Rate Limiting binding es post-MVP.

## Media (R2)
- Entrada máx. **2 MB**, ya normalizada en el navegador a WebP full 1600 px + thumb 600 px. La api revalida magic bytes (WebP real), dimensiones y peso.
- Logo de tienda (`POST /panel/store/logo`): exige `logo` (WebP ≤ 2 MB, ≤ 1600 px) junto con `favicon` (PNG 32×32 ≤ 64 KB) y opcionalmente `appleTouchIcon` (PNG 180×180 ≤ 256 KB), validados por magic bytes, dimensiones y peso; `DELETE /panel/store/logo` borra todos los objetos asociados de R2 y limpia las columnas en D1.
- Topes: 8 imágenes por producto, 10 slides de hero.
- Keys aleatorias por tienda, `Cache-Control` inmutable, `Content-Type` correcto al servir (`image/webp` o `image/png`).
- Si R2 falla → 5xx y **sin fila en D1**.

## Borrado de tienda
Verifica permiso (`store_delete:write`, solo `owner`) y confirmación (owner: contraseña + slug; console: slug), escribe `audit_log`, borra R2 y luego D1 en el orden de PLAN.md §6.13 eliminando `store_invitations`, `store_members` y las sesiones, cuentas, `store_verifications` (coincidencia exacta, nunca `LIKE '%email%'`) y `store_users` de todos los miembros (`owner`, `editor`, `reader`), y reserva el slug 90 días. Si R2 falla, aborta antes de tocar D1. Ver [`docs/adr/0005-roles-por-tienda.md`](../../docs/adr/0005-roles-por-tienda.md).

## Tests (cada endpoint)
Caso feliz, entrada inválida, acceso cruzado entre tiendas (A no lee ni escribe datos de B) y acceso con el reino equivocado. Negativos de auth obligatorios: OTP expirado, intentos agotados, reenvío antes de 60 s, intent ya consumido, cookie de tienda en console y viceversa, login en host/correo ajeno → 401 INVALID_CREDENTIALS sin cookie (403 STORE_MISMATCH queda como defensa de membresía tras autenticar). Sin servicios reales: Resend simulado, D1/R2 locales.
