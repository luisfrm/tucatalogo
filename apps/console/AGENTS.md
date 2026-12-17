# apps/console — reglas

Backoffice SaaS en `console.tucatalogo.live`. Reino de auth `console`. Datos solo por service binding.

- `/init`: sin campo de token. En prod está detrás de Cloudflare Access; luego TOTP obligatorio y backup codes mostrados una vez. Si ya existe un admin, la api responde 410.
- Login, `/2fa`, recuperar y restablecer contraseña. 2FA obligatorio en toda sesión.
- Listado de tiendas con búsqueda y filtro por estado. Detalle: email del owner, slug, status, fechas, nº de productos y slides.
- Suspender con motivo, reactivar, eliminar con confirmación escribiendo el slug, y vista de audit log.
- Sin UI de gestión de admins. Nada de impersonar ni de editar datos de la tienda.
- Tema neutral de densidad alta. Confirmaciones explícitas en acciones destructivas; estados de carga, vacío y error.
- El copy de errores se resuelve con el mapa único de `@tucatalogo/shared` (`resolveConsoleApiError`/`resolveFieldErrors` en `app/lib/errors.ts`); no hay `describeApiError` local ni se pinta `error.message` crudo. `app/lib/errors.ts` conserva solo la forma del error (`toApiErrorShape`, `statusFromApiError`, `isRateLimited`). Los fallos `INTERNAL`/`VALIDATION_ERROR` con mensaje específico por ruta de la API se canonicalizan al copy del `code` (`Error interno. Inténtalo de nuevo.` / `Revisa los datos del formulario.`); para un texto distinto hace falta un `code`/`reason` estable y su entrada en el mapa compartido.
- Componentes de `@tucatalogo/ui` (#61): `ConfirmDialog` usa `Dialog` (Radix: foco atrapado, Escape, `DialogClose` y `aria-labelledby`/`aria-describedby` a `DialogTitle`/`DialogDescription`) con `<Form method="post">` e `intent` oculto; `TextAreaField` delega en `Textarea` con `min-h-24 py-2`. Los envíos usan `Button loading` (spinner + `aria-busy`, `disabled` forzado) con la etiqueta de reposo estable, sin cambiar el texto durante el envío.
- Loading de navegación compartido (#60): el Layout de `root` ejecuta `useNavigationPending` una vez, monta `NavigationProgress` y comparte el estado con `NavigationPendingProvider`; `AppShell` (autenticado) y `AuthShell` (públicas) consumen `NavigationPendingContent`/`useNavigationPendingView` con su mapper en `app/lib/skeleton-routes.ts` (listas `panel-list`, ficha `panel-dashboard`, configuración `panel-form`, resto `generic`). Mismo anti-flicker de 120 ms que `web`, skeleton en cross-route, atenuación + `aria-busy` en same-route y sin barra local (`console-progress` eliminado). Cuando una navegación acaba en ErrorBoundary el estado vuelve a `idle` y se apagan barra y skeleton.
