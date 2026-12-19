# ADR 0006 — Correo agnóstico entre tiendas (cuentas independientes por tienda, E05)

- **Fecha:** 2026-12-18
- **Estado:** aceptado
- **Contexto:** épica E05 (issues #128, #129 y #130). Enmienda el alcance de la
  regla «una cuenta = una tienda» y del backlog V2 «cuentas multi-tienda» de
  [`docs/adr/0005-roles-por-tienda.md`](./0005-roles-por-tienda.md).

## Contexto

Con el esquema inicial y E03, `store_users.email` era globalmente único. Esto
impedía que un mismo correo:

- Creara una segunda tienda en el registro público (`/registro`).
- Fuera invitado como `editor` o `reader` a otra tienda (`409
  EMAIL_BELONGS_TO_OTHER_STORE`).

Permitir una misma identidad compartida entre tiendas (estilo
`organization` multi-tenant) habría debilitado el aislamiento de sesiones,
contraseñas, recuperación de acceso y borrado de tienda.

## Decisión

Se adopta el modelo de **cuentas independientes por tienda**: cada fila de
`store_users` pertenece a una única tienda, pero el mismo correo electrónico
puede existir en múltiples tiendas como cuentas completamente separadas.

1. **Esquema (#128)**
   - `store_users.store_id` (`NOT NULL`, sin FK a `store` por el ciclo con
     `store.owner_id` en el alta atómica).
   - Unicidad `UNIQUE(store_id, email)` (reemplaza el `UNIQUE(email)` global)
     e índice por `store_id`.
   - `store.owner_id` único y `UNIQUE(store_members.user_id)` se mantienen:
     **una cuenta (`store_users.id`) = una tienda**.

2. **Auth acotado por tienda (#129)**
   - El adaptador de Better Auth del reino `store` y las verificaciones en
     `store_verifications` (`store:<storeId>:...`) están acotados al `storeId`
     resuelto en servidor desde `x-store-slug`.
   - `/auth/store/login`, `/auth/store/password/forgot` y
     `/auth/store/password/reset` exigen `x-store-slug` válido.
   - Si el correo no existe en esa tienda (o la contraseña no corresponde a esa
     tienda), login responde `401 INVALID_CREDENTIALS` sin emitir cookie.
   - Si llega una cookie de sesión de otra tienda, el API responde `403
     STORE_MISMATCH` sin emitir ni extender `Set-Cookie`.
   - Expulsar un miembro o borrar una tienda no toca las filas de `store_users`,
     `store_accounts`, `store_sessions` ni `store_verifications` de otras
     tiendas con el mismo correo (incluida la guarda para filas legadas sin
     prefijo).

3. **Registro e invitaciones agnósticos al correo (#130)**
   - **Registro (`apps/api/src/services/signup.ts`):** `POST
     /auth/store/signup/otp` envía el OTP aunque el correo ya exista en otra
     tienda; `POST /auth/store/signup` solo revalida disponibilidad de slug
     (ocupado o en cuarentena) y crea un `store_users` nuevo con el `store_id`
     de la tienda nueva, contraseña propia y membresía `owner`.
   - **Invitaciones (`apps/api/src/services/members.ts`):** invitar, reenviar y
     aceptar comprueban unicidad solo dentro de `(store_id, email)`. Solo
     bloquea `409 ALREADY_STORE_MEMBER` si ya pertenece a la **misma** tienda.
   - Se retira `EMAIL_BELONGS_TO_OTHER_STORE` del contrato
     (`@tucatalogo/types`), del mapa de copy (`@tucatalogo/shared`) y del API.
   - Aceptar una invitación con un correo existente en otra tienda crea un
     `store_users` nuevo (`store_id` de la tienda invitante), `store_accounts`
     con la contraseña elegida para esa tienda y `store_members`. La cuenta y
     sesión de la otra tienda no se ven afectadas.

## Consecuencias

- Un dueño o colaborador puede participar en varias tiendas con el mismo correo,
  pero con contraseñas, roles y sesiones host-only completamente independientes.
- Se elimina la necesidad de un selector multi-tienda en sesión; la parte de
  «cuentas multi-tienda (V2)» sale del backlog de Fase 2 en
  [`PLAN.md`](../../PLAN.md) §19. El traspaso de propiedad (`owner`) sigue en
  V2.
- No se filtran credenciales, sesiones ni verificaciones entre tiendas.

## Referencias

- [`PLAN.md`](../../PLAN.md) (§2.1 D2, §4.5 A/B, §6.3, §6.5, §6.5.2, §6.12, §7.3, §7.8, §19)
- [`AGENTS.md`](../../AGENTS.md) (reglas 5 y 15)
- [`docs/adr/0005-roles-por-tienda.md`](./0005-roles-por-tienda.md)
- [`apps/api/src/auth/README.md`](../../apps/api/src/auth/README.md)
- [`apps/api/src/routes/README.md`](../../apps/api/src/routes/README.md)
