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

## Loading de navegación (`src/libs/navigation-pending.ts`)

- Lógica pura sin React ni router, consumida por el hook de `@tucatalogo/ui` y por sus tests (anti-flicker compartido por web, console y commercial, #32/#60):
  - `DEFAULT_NAVIGATION_DELAY_MS = 120`.
  - `resolveNavigationFlags({ state, targetPathname, formMethod, currentPathname, delayElapsed })`: excluye `submitting`, POST same-route y `useFetcher`; incluye GET cross/same-route y POST con redirect a otra ruta; `showPending` solo con `isNavigating` y delay vencido.
  - `scheduleNavigationPending(isNavigating, delayMs, onVisibleChange)`: timer anti-flicker con cancelación; `delayMs <= 0` muestra al instante; al pasar a no navegando apaga de inmediato (también cuando la navegación acaba en ErrorBoundary y el state vuelve a `idle`).
