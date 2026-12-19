# Autenticación (F2)

Dos reinos de **better-auth 1.7.25** sobre D1 (Drizzle): `console` (global para
admins) y `store` (acotado por `storeId` resuelto en servidor desde
`x-store-slug`, E05 #129, de modo que cada tienda solo lee y escribe sus
propios `store_users` y sus propias `store_verifications` bajo
`store:<storeId>:`). Ninguno monta el handler HTTP de la librería: el API
expone rutas propias (`/auth/store/*`, `/auth/console/*`) que validan Zod,
aplican rate limits y llaman a `auth.api.*` en servidor.

## Contrato para los frontends (service binding)

1. El worker que atiende el host público reenvía la petición al API con:
   - `cookie`: **la cookie del navegador tal cual** (`request.headers.get("cookie")`).
   - `x-store-slug`: slug resuelto del `Host` (o del `?siteId` de dev) **en el
     servidor**. Sobrescribe siempre cualquier valor que venga del navegador.
   - `x-client-ip`: IP real del cliente, si la conoces (`cf-connecting-ip`).
     Solo se usa para rate limiting y se guarda hasheada.
2. Copia **todas** las `set-cookie` de la respuesta del API a la respuesta del
   navegador, sin reescribir el host ni el `Domain`:

   ```ts
   const apiResponse = await api(request); // service binding
   const response = new Response(apiResponse.body, apiResponse);
   for (const cookie of apiResponse.headers.getSetCookie()) {
     response.headers.append("set-cookie", cookie);
   }
   return response;
   ```

3. El navegador nunca ve un token: las respuestas de auth no incluyen
   `token`, y las cookies son `HttpOnly`.

### Cabeceras internas

| Cabecera | Uso | Obligatoria |
| --- | --- | --- |
| `x-store-slug` | Reino tienda: login, session y recuperación de contraseña (`forgot`/`reset`). Nunca se lee del body. | Sí en `/auth/store/login`, `/auth/store/session`, `/auth/store/password/forgot` y `/auth/store/password/reset` |
| `x-client-ip` | Rate limits y `session.ip_address`. | No |

`storeId` sale **siempre** de la sesión + tienda resuelta en servidor (relectura
fresca en `store_members`; ver [`docs/adr/0005-roles-por-tienda.md`](../../../../docs/adr/0005-roles-por-tienda.md));
nunca de `body`, `query` arbitraria ni cabecera del navegador.

> **B1:** el API ya **no** acepta `?siteId` para resolver la tienda. La única
> fuente es `x-store-slug`, que fija el worker que atiende el host. En local,
> ese worker debe resolver el `?siteId` que use el frontend a un slug antes de
> llamar al API (o, más simple, mandar el slug directamente). Cualquier
> `?siteId` en una petición de auth se ignora y la respuesta es 400
> `STORE_SLUG_MISSING` si falta la cabecera.

### Cookies

| Reino | Nombre en local | Nombre en dev/prod | Atributos |
| --- | --- | --- | --- |
| tienda | `store.session_token` | `__Secure-store.session_token` | `HttpOnly; SameSite=Lax; Path=/`, `Secure` fuera de local, **sin `Domain`** |
| console | `console.session_token` | `__Secure-console.session_token` | idem |
| challenge 2FA | `console.two_factor` | `__Secure-console.two_factor` | 10 min |

Reenvía las cookies por nombre-que-llegue (`getSetCookie()`), nunca
hardcodees el prefijo `__Secure-`: depende del entorno.

### Console: 2FA opcional y cuándo sale la cookie de sesión (M1)

El 2FA TOTP es **opcional** para el admin del console y se activa/desactiva desde **Configuración** (`/configuracion`).
Cuando el 2FA **está activo** (`twoFactorEnabled = true` y `admin_two_factor.verified = 1`), la cookie de sesión de console **solo** la emite `POST /auth/console/2fa/verify`.

| Petición | Cookies que devuelve | Cuerpo |
| --- | --- | --- |
| `POST /auth/console/init` | `console.session_token` | `{ admin }` (`twoFactorEnabled: false`) |
| `POST /auth/console/login` (2FA desactivado) | `console.session_token` | `{ admin, twoFactorRequired: false }` |
| `POST /auth/console/login` (2FA activo) | `console.two_factor` | `{ admin: null, twoFactorRequired: true }` |
| `POST /auth/console/2fa/enable` | **ninguna** (exige sesión) | `{ totpUri, secret, issuer, account, backupCodes }` |
| `POST /auth/console/2fa/confirm` | `console.session_token` rotada | 204 |
| `POST /auth/console/2fa/disable` | `console.session_token` rotada | 204 |
| `POST /auth/console/2fa/verify` | `console.session_token` | 204 |

`GET /console/*` y `GET /auth/console/session` exigen consistencia entre `admin_users.two_factor_enabled` y `admin_two_factor.verified`: si difieren (p. ej. `twoFactorEnabled = 1` sin verificar), responden 403 `TWO_FACTOR_REQUIRED`.


## Outbox de email de desarrollo (local)

Con `ENVIRONMENT=local` **y** `EMAIL_DRIVER=memory`, el driver `memory` guarda el
último correo por destinatario en un ring buffer **en memoria del isolate**
(nunca en logs ni en D1) y lo expone para navegador/E2E:

```bash
# OTP del registro (o el último correo de ese email)
curl "http://127.0.0.1:9797/dev/outbox?to=duena@example.com"
# último correo emitido, sin conocer el destinatario (flujo de console)
curl "http://127.0.0.1:9797/dev/outbox/last"
```

Respuesta (`Cache-Control: no-store`):

```json
{
  "to": "duena@example.com",
  "kind": "otp",
  "subject": "Tu código de verificación · TuCatálogo",
  "text": "…código 123456…",
  "html": "<!doctype html>…",
  "createdAt": "2026-11-17T08:12:03.114Z",
  "code": "123456"
}
```

Para `kind: "reset"` viene `resetUrl` (enlace absoluto) en vez de `code`, y para `kind: "invite"` viene `inviteUrl` (enlace absoluto de 48 h al host de la tienda).
404 si no hay correo para ese destinatario o el outbox está vacío; 400 sin `to`.
Fuera de `local` (dev/prod) o con otro driver, la ruta responde **404**: no hay
bypass por cabecera ni por query, y no forma parte de `AppType`.

`EMAIL_DRIVER=console` sigue disponible como alternativa: imprime el OTP y el
enlace en el log de `wrangler dev`.

## Rutas

| Método | Ruta | Respuesta |
| --- | --- | --- |
| GET | `/auth/store/slug-check?slug=` | 200 `{ slug, available, reason, links }` |
| POST | `/auth/store/signup/otp` | 202 `{ ok, resendAfterSeconds, expiresInMinutes }` (envía OTP aunque el correo ya exista en otra tienda; solo rechaza por slug inválido/ocupado/en cuarentena) |
| POST | `/auth/store/signup` | 201 `{ user, store, links }` (revalida slug y crea `store_users` con `store_id` propio + tienda + membresía `owner`) |
| POST | `/auth/store/login` | 200 `{ user, store, role, expiresAt }` + cookie (cualquier miembro en `store_members`) |
| GET | `/auth/store/session` | 200 `{ user, store, role, expiresAt }` (membresía fresca) |
| POST | `/auth/store/logout` | 204 + cookies de borrado |
| POST | `/auth/store/password/forgot` | 202 `{ ok: true }` (exige `x-store-slug`; misma respuesta exista o no el email **en esa tienda**; verifica membresía activa en la tienda resuelta) |
| POST | `/auth/store/password/reset` | 204 (exige `x-store-slug`; verificaciones acotadas a `store:<storeId>:` y cambio/revocación solo para el usuario de esa tienda) |
| GET | `/auth/store/invitations/preview?token=` | 200 `{ email, role, expiresAt, store }` (sin sesión; valida token 48 h) |
| POST | `/auth/store/invitations/accept` | 201 `{ user, store, role, expiresAt }` (crea `store_users` nuevo con `store_id` de la tienda invitante y `email_verified=1` + `store_accounts` + `store_members`, aunque el correo exista en otra tienda; sin crear sesión) |
| GET | `/auth/console/init-status` | 200 `{ available }` |
| POST | `/auth/console/init` | 201 `{ admin }` + cookie de sesión |
| POST | `/auth/console/login` | 200 `{ admin, twoFactorRequired }` (+ cookie de sesión o challenge) |
| GET | `/auth/console/session` | 200 `{ admin, expiresAt }` |
| POST | `/auth/console/logout` | 204 |
| POST | `/auth/console/2fa/enable` | 200 `{ totpUri, secret, issuer, account, backupCodes }` (exige sesión + contraseña) |
| POST | `/auth/console/2fa/confirm` | 204 + cookie de sesión rotada (exige sesión + TOTP) |
| POST | `/auth/console/2fa/disable` | 204 + cookie de sesión rotada (exige sesión + contraseña) |
| POST | `/auth/console/2fa/verify` | 204 + cookie de sesión |
| POST | `/auth/console/password/forgot` | 202 `{ ok: true }` |
| POST | `/auth/console/password/reset` | 204 |

Errores: envelope `{ error: { code, message, reason?, details?, requestId } }`.
`reason` es el sub-código estable; catálogo en `src/constants/auth.ts`
(`AUTH_REASONS`). `429` siempre lleva `Retry-After`.

## Middlewares para el panel y el console

```ts
import {
  requireAdminSession,
  requirePermission,
  requireStoreSession,
} from "./middleware/session";

panel.use("*", requireStoreSession); // deja storeId / storeSlug / store / storeUser / storeRole
panelStore.get("/", requirePermission("settings", "read"), handler); // 403 ROLE_FORBIDDEN si no aplica
console.use("*", requireAdminSession); // deja c.get("adminId") / adminUser (2FA completado)
```

`storeId` sale **siempre** de la sesión + tienda resuelta en servidor (relectura
fresca en `store_members`; ver [`docs/adr/0005-roles-por-tienda.md`](../../../../docs/adr/0005-roles-por-tienda.md));
nunca de `body`, `query` arbitraria ni cabecera del navegador.

## Variables

| Variable | Dónde | Notas |
| --- | --- | --- |
| `BETTER_AUTH_SECRET_STORE` / `_CONSOLE` | secreto | 32+ bytes; falta → 503 |
| `RESEND_API_KEY` | secreto | obligatorio con `EMAIL_DRIVER=resend` |
| `TURNSTILE_SECRET_KEY` | secreto | obligatorio con `TURNSTILE_MODE=enabled` |
| `EMAIL_DRIVER` | var | `memory` (local + outbox) \| `console` (solo local) \| `resend` |
| `EMAIL_FROM` / `RESEND_FROM` | var | remitente; `RESEND_FROM` tiene prioridad |
| `TURNSTILE_MODE` | var | `test` \| `enabled` \| `disabled` (solo local) |
| `STORE_ORIGIN_TEMPLATE` | var | `https://{slug}.tucatalogo.live` |
| `CONSOLE_ORIGIN` | var | `https://console.tucatalogo.live` |

Sin fallback: cualquier variable ausente o modo desconocido responde `503` con
log de error (nunca un valor por defecto).
