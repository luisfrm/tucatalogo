# apps/console — reglas

Backoffice SaaS en `console.tucatalogo.live`. Reino de auth `console`. Datos solo por service binding (invariante en `AGENTS.md`).

- `/init`: sin campo de token. En prod está detrás de Cloudflare Access; luego TOTP obligatorio y backup codes mostrados una vez. Si ya existe un admin, la api responde 410.
- Login, `/2fa`, recuperar y restablecer contraseña. 2FA obligatorio en toda sesión.
- Listado de tiendas con búsqueda y filtro por estado. Detalle: email del owner (`store.owner_id`), slug, status, fechas, nº de productos y slides.
- Suspender con motivo, reactivar, eliminar con confirmación escribiendo el slug (reutiliza el hard delete completo incluyendo todos los miembros e invitaciones; ver `docs/adr/0005-roles-por-tienda.md`), y vista de audit log.
- Sin UI de gestión de admins ni gestión de miembros/roles de tienda. Nada de impersonar ni de editar datos de la tienda.
- Tema neutral de densidad alta. Confirmaciones explícitas en acciones destructivas; estados de carga, vacío y error.
- El copy de errores sigue el mapa único de `@tucatalogo/shared` (invariante en `AGENTS.md`; ver también `docs/adr/0004-request-navigation-contract.md`): `resolveConsoleApiError`/`resolveFieldErrors` en `app/lib/errors.ts`, sin `describeApiError` local. `app/lib/errors.ts` conserva solo la forma del error (`toApiErrorShape`, `statusFromApiError`, `isRateLimited`). Los fallos `INTERNAL`/`VALIDATION_ERROR` con mensaje específico por ruta de la API se canonicalizan al copy del `code` (`Error interno. Inténtalo de nuevo.` / `Revisa los datos del formulario.`); para un texto distinto hace falta un `code`/`reason` estable y su entrada en el mapa compartido.
- Componentes de `@tucatalogo/ui`: `ConfirmDialog` usa `Dialog` (Radix: foco atrapado, Escape, `DialogClose` y `aria-labelledby`/`aria-describedby` a `DialogTitle`/`DialogDescription`) con `<Form method="post">` e `intent` oculto; `TextAreaField` delega en `Textarea` con `min-h-24 py-2`. Los envíos usan `Button loading` (spinner + `aria-busy`, `disabled` forzado) con la etiqueta de reposo estable, sin cambiar el texto durante el envío.
- Loading de navegación: mecanismo compartido en `packages/ui/AGENTS.md`; reglas de rutas en `app/lib/skeleton-routes.ts` (listas `panel-list`, ficha `panel-dashboard`, configuración `panel-form`, resto `generic`). `AppShell` (autenticado) y `AuthShell` (públicas) consumen `NavigationPendingContent`/`useNavigationPendingView`. Cuando una navegación acaba en ErrorBoundary el estado vuelve a `idle` y se apagan barra y skeleton.
