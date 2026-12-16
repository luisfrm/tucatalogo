# `@tucatalogo/shared`

Constantes y utilidades puras usadas por 2+ apps. Client-safe: no importa servidor ni bindings.

## Mapa único de copy de errores/éxito (`src/libs/error-copy.ts`)

- `resolveErrorCopy({ app, code, reason, fallback? })`: copy en español por `reason` (prioridad) y luego `code`; si no hay entrada para la app cae al genérico de esa app (`web`, `console` o `commercial`). Nunca usa el `message` crudo del envelope `{error:{code,message,reason,details,requestId}}`.
- `resolveSuccessCopy(code)`: copy de éxito del panel (`?ok=` y feedback de mutaciones); desconocido → `null`.
- `resolveFieldErrors({ fieldErrors?, details?, aliases? })`: `campo → mensaje`, primer mensaje por campo, sin claves vacías.
- `resolveConsoleApiError(shape, fallback?)`: copy de console; añade la espera de `retryAfterSeconds` en 429.
- `resolveSignupApiError(error)`: copy, `fieldErrors` (alias `themeId → theme`), `reason` y `retryAfterSeconds` para el registro de commercial.
- `resolveSlugCheckCopy(reason)` y `reasonField(reason)`: motivos del slug-check en vivo y campo del formulario asociado.

Un `code`/`reason` nuevo se da de alta solo en `ERROR_COPY` de ese archivo; las apps no mantienen mapas locales.
