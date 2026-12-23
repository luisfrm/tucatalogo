# packages/db — reglas

Esquema D1 (SQLite) con Drizzle, migraciones y seeds. Modelo completo en PLAN.md §6. Si una decisión de negocio no está en PLAN.md, pregunta; no la modeles por tu cuenta.

## Modelo
- Dos reinos sin tabla `user` compartida:
  - Console: `admin_users`, `admin_sessions`, `admin_accounts`, `admin_verifications`, `admin_two_factor`.
  - Tienda: `store_users`, `store_sessions`, `store_accounts`, `store_verifications`.
- `store_users` (E05): id, store_id (**NOT NULL**, sin FK a `store` por el ciclo con `store.owner_id → store_users.id`: `createStoreWithOwner` inserta el usuario antes que la tienda), email, email_verified, name, image, timestamps. Una fila pertenece siempre a una sola tienda; `UNIQUE(store_id, email)` (el email es único por tienda, no global, para que el mismo correo pueda existir en varias tiendas) e índice por `store_id`. En Better Auth el campo `storeId` es un campo adicional oculto (`input: false`, `returned: false`) porque lo escribe el repositorio, no Better Auth.
- `signup_intent`: id, email, otp_hash, attempts, expires_at, last_sent_at, consumed_at, ip_hash, created_at. **Nunca** contraseña, nombre ni slug.
- `store`: owner_id único, slug único, status (`pending|active|suspended`), suspended_by (`owner|admin`), suspended_reason, suspended_at, theme_id, primary_color, color_mode_default, currency, whatsapp_number, whatsapp_message_template, address, phone, bio, logo_key, favicon_key, apple_touch_icon_key, timestamps. Estado solo en `status` (sin columna de activación). Checks de coherencia de suspensión y de moneda. `primary_color` es **columna legada** (NOT NULL sin DEFAULT): no está en los contratos; el service escribe internamente `getTheme(themeId).defaultPrimaryColor`; limpieza física pendiente en una tarea `schema` futura.
- `store_link`: id, store_id (FK cascade), label, url, sort_order, timestamps. Enlaces ordenables de la home linktree; índice `(store_id, sort_order)`; sin `is_active`; tope de 10 y validación de URL (http/https absoluta o ruta interna `/...`, sin `//` ni `javascript:`/`data:`/`mailto:`) en el service.
- `store_members` (ver [`docs/adr/0005-roles-por-tienda.md`](../../docs/adr/0005-roles-por-tienda.md)): id, store_id (FK cascade), user_id (FK→`store_users.id` **sin cascade**), role (`owner|editor|reader`), timestamps. `UNIQUE(store_id, user_id)`, `UNIQUE(user_id)` (una cuenta `store_users.id` = una tienda; el mismo email puede tener cuentas independientes en otras tiendas, ver [`docs/adr/0006-correo-agnostico-entre-tiendas.md`](../../docs/adr/0006-correo-agnostico-entre-tiendas.md)) y owner único por tienda con índice único parcial `WHERE role = 'owner'`; índice por `store_id`. El backfill de `store.owner_id` se hace en la migración.
- `store_invitations` (ver [`docs/adr/0005-roles-por-tienda.md`](../../docs/adr/0005-roles-por-tienda.md)): id, store_id (FK cascade), email (minúsculas en el service), role (`editor|reader`, sin `owner`), token_hash (nunca el token en claro), status (`pending|accepted|expired|revoked`), expires_at, invited_by (FK→`store_users.id` sin cascade), created_at, accepted_at. Índice único parcial `(store_id, email) WHERE status = 'pending'`; índices por `store_id` y `expires_at`.
- `category`: `unique(store_id, slug)`.
- `product`: price_minor entero ≥ 0, is_active, is_deleted, sort_order. **Sin `currency`**. Unique parcial `(store_id, slug) WHERE is_deleted = 0`. `category_id` con `on delete set null`.
- `product_image`: r2_key base, alt obligatorio, width, height, sort_order.
- `hero_slide`: image_desktop_key, image_mobile_key, title, subtitle, cta_label, cta_url, sort_order, is_active.
- `slug_reservation`: slug único, store_id sin FK, reason, reserved_until (+90 días).
- `audit_log`: actor_type, actor_id, store_id y store_slug sin FK (sobreviven al borrado), action, target, metadata JSON acotado, ip_hash, created_at. Append-only.
- `rate_limit_counter`: ventana fija, sujeto hasheado.
- `product_stats_daily` (E06, issue #152): id, store_id (FK cascade), product_id (FK cascade), date (día **UTC** `YYYY-MM-DD`, texto con CHECK de forma), product_views, add_to_cart, whatsapp_orders (enteros ≥ 0, CHECK; sin DEFAULT: el cron de #153 escribe siempre los tres en su UPSERT), timestamps. `UNIQUE(store_id, product_id, date)` (clave de idempotencia del cron) e índice `(store_id, date)`. Solo conteos, sin datos personales; la lee `GET /panel/stats`.

## Reglas
- Timestamps `integer` epoch ms; booleanos 0/1; dinero en unidad mínima. Sin `default` en estado o configuración: lo asigna el service.
- Índices por `store_id`; `(store_id, category_id)`; `(product_id, sort_order)`; `(store_id, is_active, sort_order)` en hero; `(store_id, sort_order)` en `store_link`; `email` en `signup_intent`; `reserved_until`; `(store_id, date)` en `product_stats_daily`; `audit_log` por tienda, actor y acción.
- FKs `on delete cascade` en hijos de tienda/producto; `set null` solo en `product.category_id`.
- Migraciones con `drizzle-kit generate`. Nunca edites una migración ya aplicada. Toda migración compatible hacia atrás (expand/contract): prod solo aplica esquema. Evita ALTER complejo (patrón de recrear tabla) y cuida transacciones y lotes.
- Seeds SQL versionados en `packages/db/seeds`, solo local/dev. Prod sin seeds. El primer admin no es seed: se crea con `/init`.
- Exporta tipos inferidos y helpers que reciban `store_id` explícito; ningún helper global sin filtro por tienda.
- Generar migraciones solo en tareas `schema` de la fábrica (una a la vez).
