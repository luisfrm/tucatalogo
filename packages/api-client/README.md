# `@tucatalogo/api-client`

Cliente **solo servidor** del API de TuCatálogo (service binding en dev/prod o
`API_INTERNAL_URL` en local). El navegador nunca llama al API; lo usan
loaders/actions/resource routes de `apps/web`, `apps/commercial` y
`apps/console`.

Contrato y decisiones completas:
[`docs/adr/0004-request-navigation-contract.md`](../../docs/adr/0004-request-navigation-contract.md).

## Motor de peticiones

- `createServerApi(runtime)` devuelve `request(path, init)` (Response cruda) y
  `json<T>(path, init?, parse?)` (parsea JSON; en non-2xx lanza
  `ApiResponseError(path, status, code)` y nunca devuelve un valor degradado).
  Acepta `{ API, API_INTERNAL_URL }`, `{ api }` (cliente existente) o
  `{ transport }`. Sin binding/transporte: 503 + log (`api.missing_transport`),
  sin `fetch` ni fallback a URL pública.
- `forwardRequestHeaders(request)` copia solo `accept`, `authorization`,
  `content-type`, `cookie`, `origin`, `referer`, `x-requested-with`; nunca
  `host`. Un body JSON fuerza `content-type: application/json`; GET/HEAD sin
  body no mandan `content-type`; `FormData` viaja como multipart sin forzar JSON.
- `json<T>()` acepta un `parse` (schema Zod de `@tucatalogo/types`) para validar
  la salida en runtime. Sin `parse` la firma es genérica y no valida forma: el
  dominio siempre pasa parser; si añades funciones nuevas, hazlo igual.
- `ApiResponseError` extiende `ApiClientError` (se conserva `instanceof
  ApiClientError`, `status`, `code`, `reason`, `details`, `requestId`) y añade
  `path`, `body`, `fieldErrors`. El envelope esperado es
  `{error:{code,message,reason?,details?,requestId}}`.

## Mutaciones

- `MutationResult<T>` =
  `{ok:true,data:T} | {ok:false,status,code,body,fieldErrors?,reason?,requestId?}`.
- `sendMutation<T>(runtime, request, path, method, input, parse)` serializa JSON,
  reenvía las cabeceras allowlist, aplica `parse` solo con 2xx (lanza si la
  salida es inválida) y devuelve fallo tipado en cualquier non-2xx con `code` y
  `fieldErrors` del envelope. JSON inválido en error → `code:null`, `body:null`.
  Un fallo de transporte (sin binding/fetch) lanza 503 tras log.

## Dominio

Las funciones de dominio (`*/panel/*`, `*/public/*`, auth y console) se
envuelven en el motor y validan su salida con schemas de `packages/types`; los
helpers `apiHeaders`/`apiSetCookies`/`copyApiSetCookies` siguen disponibles y
las subidas multipart usan `FormData`. El cliente Hono RPC (`createApiClient`)
y `readApiJson`/`readApiVoid` se conservan por compatibilidad.

## Tests

- Helpers de test de actions en las apps:
  `@tucatalogo/shared/testing` (`actionRequest`) fabrica un `Request` POST
  `.data?_routes=...`.
- Este paquete se prueba con `pnpm --filter @tucatalogo/api-client test`; sin
  red real (se stubbea el binding/transporte).
