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
