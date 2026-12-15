# ADR 0003 — Retirar `primaryColor` del contrato dejando `store.primary_color` legada (expand/contract)

- **Fecha:** 2026-12-15
- **Estado:** aceptado
- **Decisión del owner.** Implementa la fase 2 del plan expand/contract de
  `store.primary_color` (issue #9).

## Contexto

El color principal lo fija el tema: no es customizable. Desde #6 ningún
consumidor de UI lo lee ni lo escribe. Pero la columna física
`store.primary_color` es `NOT NULL` **sin `DEFAULT`** (PLAN §6.5), y el deploy
aplica migraciones **antes** que el código; además puede haber filas
existentes con valor.

## Decisión

1. **Contrato:** `primaryColor` sale de `PublicStore`, `PanelStore`,
   `PanelStoreUpdateInput`, `ConsoleStoreDetail` y `SignupInput`.
   `PATCH /panel/store` y `POST /auth/store/signup` son objetos estrictos:
   enviar `primaryColor` (o cualquier campo desconocido) devuelve
   `400 VALIDATION_ERROR`.
2. **Escritura interna:** al crear la tienda, el service escribe
   `getTheme(themeId).defaultPrimaryColor` en la columna legada para satisfacer
   el `NOT NULL` sin `DEFAULT`, sin exponerlo en ningún contrato.
3. **Columna intacta:** `store.primary_color` no se altera ni se elimina en
   esta migración. `packages/db` la mantiene en el esquema y
   `assertStoreReadable` sigue comprobando su formato al leer (corrupción →
   500 + log).
4. **Limpieza futura:** cuando el código ya no la referencie (ni siquiera para
   la escritura interna), una tarea `schema` posterior eliminará la columna
   con una migración de contract.

## Consecuencias

- Los consumidores dejan de mostrar/enviar color (ajuste mínimo en `web`,
  `commercial`, `console` y e2e); la UI de contacto/bio/links es de #7/#10.
- La migración de este issue (`0002_fluffy_solo.sql`) es puramente aditiva:
  `store.address/phone/bio` (null, sin `DEFAULT`) y `store_link`.
- El color real de storefront y panel pasa a ser el del tema / la base neutra
  del surface, sin valor customizable por tienda.
