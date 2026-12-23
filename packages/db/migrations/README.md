# Migraciones D1

Migraciones SQL versionadas generadas con
`pnpm --filter @tucatalogo/db generate` (drizzle-kit a partir de `schema/`).

- `0000_great_magneto.sql`: esquema inicial de F1 (PLAN §6): 17 tablas, dos
  reinos de auth (`admin_*`, `store_*`), negocio (`store`, `category`,
  `product`, `product_image`, `hero_slide`, `signup_intent`,
  `slug_reservation`, `audit_log`), checks e índices de listado.
- `0002_fluffy_solo.sql` (issue #9): aditiva y compatible hacia atrás.
  Añade `store.address`, `store.phone`, `store.bio` (text null, sin `DEFAULT`)
  y la tabla `store_link` con índice `(store_id, sort_order)` y FK cascade a
  `store`. No toca `store.primary_color` (columna legada).
- `0004_lean_dragon_lord.sql` (issue #82, E03): aditiva y compatible hacia atrás.
  Crea `store_members` (roles `owner|editor|reader`, `UNIQUE(store_id, user_id)`,
  `UNIQUE(user_id)` y owner único parcial) y `store_invitations` (roles
  `editor|reader`, estados `pending|accepted|expired|revoked`, pending única
  parcial por `(store_id, email)`). Incluye backfill idempotente (`INSERT OR
  IGNORE`) de la membresía `owner` desde `store.owner_id` para las tiendas
  existentes. Decisión de diseño en [`docs/adr/0005-roles-por-tienda.md`](../../../docs/adr/0005-roles-por-tienda.md).
- `0005_mighty_hydra.sql` (issue #128, E05): expand/compatible hacia atrás.
  Recrea `store_users` con `store_id` NOT NULL (sin FK a `store` por el ciclo
  con `store.owner_id`) y `UNIQUE(store_id, email)` en lugar del UNIQUE(email)
  global. Backfill desde `store_members.store_id`: si una cuenta no tiene
  membresía, el NOT NULL hace fallar la migración (sin valor inventado).
  `PRAGMA defer_foreign_keys` + copia/restauración de `store_sessions` y
  `store_accounts` preservan hijas y FKs durante la reconstrucción en la
  transacción implícita de D1. Generada con drizzle-kit y ajustada al patrón de
  recreación de tabla.
- `0006_tidy_night_thrasher.sql` (issue #152, E06): aditiva y compatible hacia
  atrás. Crea `product_stats_daily` (agregados diarios por tienda y producto,
  día UTC `YYYY-MM-DD`) con FKs cascade a `store` y `product`, conteos
  `product_views`, `add_to_cart` y `whatsapp_orders` ≥ 0 (CHECK, sin `DEFAULT`),
  CHECK de forma de `date`, `UNIQUE(store_id, product_id, date)` (clave de
  idempotencia del cron de #153) e índice `(store_id, date)`.

## Reglas

- Local: `pnpm db:migrate:local`.
- Dev/prod: `wrangler d1 migrations apply <db> --env <env> --remote` (solo en
  CI/CD, PLAN §13.2).
- **Nunca** se edita una migración ya aplicada: se añade otra.
- Toda migración debe ser compatible hacia atrás (expand/contract): primero
  añadir y desplegar, retirar en una release posterior (PLAN §13.3).
- Prod solo aplica esquema, sin seeds.
- `migrations/meta/` y `_journal.json` son parte del versionado: no se editan a
  mano.
