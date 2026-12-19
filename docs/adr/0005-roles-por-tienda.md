# ADR 0005 — Roles y membresía por tienda (E03)

- **Fecha:** 2026-12-17
- **Estado:** aceptado
- **Contexto:** épica E03 (issues #82–#87). Cierra el modelo multiusuario de cada
  tienda manteniendo el aislamiento por tienda, los dos reinos separados y la
  regla una cuenta = una tienda.

## Contexto

En el MVP inicial una tienda tenía un único usuario (`store.owner_id` en
`store_users`). Para permitir equipos dentro de una tienda sin compartir
credenciales ni romper el modelo de dos reinos, hacía falta incorporar roles por
tienda, invitaciones seguras y un ciclo de vida consistente (suspensión,
reactivación, expulsión y borrado definitivo).

> **Enmienda E05 (2026-12-18):** tras #128, #129 y #130, `store_users` incluye
> `store_id` con `UNIQUE(store_id, email)` y cada cuenta (`store_users.id`)
> sigue perteneciendo a una única tienda (`UNIQUE(store_members.user_id)`), pero
> el mismo correo puede existir en varias tiendas como cuentas independientes
> con su propia contraseña y sesión. Ver
> [`docs/adr/0006-correo-agnostico-entre-tiendas.md`](./0006-correo-agnostico-entre-tiendas.md).

## Decisión

1. **Modelo de membresía (`store_members`)**
   - El rol vive en [`packages/db/schema/store-member.ts`](../../packages/db/schema/store-member.ts)
     (`owner | editor | reader`), nunca en `store_users`.
   - Invariante **una cuenta = una tienda**: `UNIQUE(store_id, user_id)` y
     `UNIQUE(user_id)` en `store_members`.
   - En cada petición a `/panel/*`, `requireStoreSession` +
     `resolveStoreMembership` ([`apps/api/src/middleware/session.ts`](../../apps/api/src/middleware/session.ts),
     [`apps/api/src/services/auth-store.ts`](../../apps/api/src/services/auth-store.ts))
     releen la membresía fresca desde D1 (sin caché en cookie/JWT). Si falta
     membresía o pertenece a otra tienda → `403 STORE_MISMATCH`.
   - Cada endpoint del panel valida `requirePermission(module, action)` y el
     rol sin permiso recibe `403 ROLE_FORBIDDEN`.

2. **Matriz de permisos resumida**
   - Única fuente de verdad en
     [`packages/shared/src/libs/permissions.ts`](../../packages/shared/src/libs/permissions.ts)
     (`ROLE_PERMISSIONS`, `can`, `canRead`, `canWrite`), compartida entre API y
     UI y *fail-closed* ante módulos/roles desconocidos:

   | Módulo | `owner` | `editor` | `reader` |
   | --- | --- | --- | --- |
   | `dashboard` | leer / escribir | leer | leer |
   | `products`, `categories`, `hero`, `links` | leer / escribir | leer / escribir | leer |
   | `settings`, `logo` | leer / escribir | leer / escribir | — |
   | `store_status`, `store_delete`, `members` | leer / escribir | — | — |

3. **Invariante de owner único**
   - `store.owner_id` permanece único y señala al dueño/creador de la tienda.
   - Índice único parcial `store_members_owner_uq` sobre `(store_id) WHERE role = 'owner'`.
   - El rol `owner` es inmutable (`403 OWNER_ROLE_IMMUTABLE` al intentar
     cambiarlo o expulsarlo) y no se puede invitar con rol `owner`.
   - Si `store.owner_id` diverge de la fila `role = 'owner'` en `store_members`,
     el API responde `500 INTERNAL` + log estructurado, sin fallback.

4. **Invitaciones de 48 h y un solo uso (`store_invitations`)**
   - Solo el `owner` lista, invita (`editor` | `reader`), reenvía, revoca,
     cambia `editor` ↔ `reader` y expulsa miembros (`/panel/members/*`,
     `/panel-admin/miembros`, sin tope de seats en esta fase).
   - Token aleatorio con hash HMAC-SHA256 (`token_hash`) y TTL de **48 horas**.
   - Índice único parcial `(store_id, email) WHERE status = 'pending'`;
     reinvitar o reenviar revoca atómicamente la invitación pendiente previa.
   - La aceptación (`/auth/store/invitations/accept`, `/panel-admin/invitacion`)
     es atómica (marca `accepted` y crea `store_users` con `email_verified = 1`,
     `store_accounts` y `store_members`) y **no abre sesión**: el miembro entra
     por el login normal del host.
   - Expulsar a un miembro borra atómicamente `store_members`, `store_sessions`,
     `store_accounts`, `store_verifications` (coincidencia exacta, nunca
     `LIKE '%email%'`) y `store_users`.

5. **Ciclo de vida de la tienda con miembros**
   - **Suspensión y reactivación:** solo `owner` (`store_status:write`). El
     `owner` solo reactiva si `suspendedBy = owner`; el console reactiva
     siempre. Con la tienda suspendida, `editor` y `reader` siguen entrando al
     panel con el banner informativo, sin acciones de estado (`403 ROLE_FORBIDDEN`
     si invocan `/panel/store/suspend` o `/reactivate`).
   - **Borrado definitivo (`hardDeleteStore` / `deleteStoreRows`):** valida el
     `owner` en D1, borra R2 primero (fallo → `502` sin tocar D1) y después
     ejecuta en un batch atómico el orden de [`PLAN.md`](../../PLAN.md) §6.13,
     derivando todos los miembros (`owner`, `editor`, `reader`) por subconsulta
     viva sobre `store_members` dentro del propio batch (hijos del catálogo →
     `store_invitations` → sesiones, cuentas y verificaciones exactas por
     `value = userId` o coincidencia exacta de `identifier`, nunca
     `LIKE '%email%'` → `store_members` → `store` → `store_users` de todos los
     miembros → cuarentena del slug 90 días → `audit_log`).
   - **Console:** conserva la vista de listado/detalle con join al `owner` vía
     `store.owner_id`, mantiene suspensión/reactivación y reutiliza el hard
     delete completo. No añade gestión de miembros.

## Por qué no se usa el plugin `organization` de Better Auth

- **Auth propia sobre D1:** el API no monta el handler HTTP genérico de Better
  Auth sino rutas explícitas con Zod, rate limits en D1 y contratos propios
  (`apps/api/src/auth/README.md`).
- **Dos reinos separados:** `store_*` y `admin_*` están completamente aislados
  sin tabla `user` compartida.
- **Invariante una cuenta = una tienda:** el plugin `organization` está diseñado
  para usuarios multi-organización con `activeOrganizationId` en sesión; aquí el
  modelo impone `UNIQUE(user_id)` en `store_members` y un único `owner`
  ligado a `store.owner_id`.
- **Esquema e invariantes D1 propios:** columnas sin `DEFAULT` en DDL, índices
  parciales propios (`store_members_owner_uq`, `store_invitations_pending_uq`),
  expulsión con borrado de `store_users` y matriz de permisos pura compartida
  entre API y React Router (`@tucatalogo/shared`).

## Qué queda fuera (roadmap)

- **V1:** límites de asientos (`seats`) por plan de facturación (hoy sin tope).
- **V2:** traspaso de propiedad (`owner`). Las cuentas independientes por
  tienda con el mismo correo ya forman parte del MVP (E05, ver
  [`docs/adr/0006-correo-agnostico-entre-tiendas.md`](./0006-correo-agnostico-entre-tiendas.md)).
- **Console:** gestión de miembros o invitaciones desde el backoffice SaaS.

## Consecuencias

- Las tiendas pueden delegar operación (`editor`) y consulta (`reader`) sin
  compartir credenciales ni romper el aislamiento por subdominio/sesión.
- El borrado de tienda y la expulsión no dejan cuentas ni sesiones huérfanas ni
  afectan verificaciones de terceros por subcadena.

## Referencias

- [`PLAN.md`](../../PLAN.md) (§2.1 D2/D3, §6.5, §6.5.2, §6.5.3, §6.13, §7.8, §11.1, §19)
- [`AGENTS.md`](../../AGENTS.md)
- [`packages/shared/src/libs/permissions.ts`](../../packages/shared/src/libs/permissions.ts)
- [`apps/api/src/services/store.ts`](../../apps/api/src/services/store.ts) y
  [`apps/api/src/repositories/store.ts`](../../apps/api/src/repositories/store.ts)
- [`apps/api/src/services/members.ts`](../../apps/api/src/services/members.ts) y
  [`apps/api/src/repositories/members.ts`](../../apps/api/src/repositories/members.ts)
