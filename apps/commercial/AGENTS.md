# apps/commercial — reglas

Servida en `tucatalogo.live` (apex; `www` llega por 301). Landing y registro. Datos solo por service binding (invariante en `AGENTS.md`).

## Landing
- En español: propuesta de valor, ejemplos reales de temas, cómo funciona y CTA.
- Base neutra. Identidad de marca compartida con `console` (`COMMERCIAL_TOKENS` en `packages/themes/src/themes/admin.ts`): CTA `#A40040` con texto blanco y acento `#A4530E`. Nada de pasteles de bajo contraste en acciones.
- Mobile-first, Lighthouse ≥ 90, SEO y Open Graph básicos. Enlaces a términos y privacidad.

- Previews de temas: reutilizan `ThemePreview`/`ThemeSelector` de `@tucatalogo/ui` (variables y fuentes del tema aisladas en su contenedor con el emisor único de `packages/themes`); no hay hoja global con los 5 temas ni loader de fuentes propio.
- Controles y envíos usan `Button` de `@tucatalogo/ui`: los switchers/pills de la landing y del paso de tema son `Button` dentro de grupos con `role="group"`/`aria-pressed`, y los envíos (OTP, Continuar) usan `loading` conservando su etiqueta de reposo; la cuenta atrás mantiene sus textos y `disabled`.

## Registro de 4 pasos
Anterior/Siguiente, progreso visible y estado conservado entre pasos.
1. Propietario (nombre, correo, contraseña) y tienda (nombre, slug, moneda). Slug validado en vivo: formato, reservados, ocupado y cuarentena.
2. Tema con preview real desde `packages/themes` vía `ThemeSelector`/`ThemePreview` compartidos (tokens estáticos; sin selector de color: el color lo define el tema).
3. OTP de 6 caracteres con reenvío (60 s), expiración e intentos agotados. Turnstile en la petición de OTP (verificado en servidor).
4. Confirmación con enlaces a `slug.tucatalogo.live` y a `/panel-admin`.

- **Nada se persiste antes del OTP.** El envío final lleva el payload completo (incluida la contraseña) y el servidor revalida el slug (el correo es agnóstico entre tiendas; ver [`docs/adr/0006-correo-agnostico-entre-tiendas.md`](../../docs/adr/0006-correo-agnostico-entre-tiendas.md)).
- Nunca guardes contraseña ni OTP en `localStorage` ni `sessionStorage`.
- Si algo falla (Turnstile, envío de OTP), se muestra el error; nunca se continúa como si nada.
- Accesible por teclado, foco gestionado entre pasos y `aria-live` para errores.
- El copy de errores (`reason`/`code`) y de la comprobación de slug sigue el mapa único de `@tucatalogo/shared` (invariante en `AGENTS.md`; ver también `docs/adr/0004-request-navigation-contract.md`): `resolveSignupApiError`/`resolveSlugCheckCopy`; `app/features/signup/messages.ts` solo adapta la forma del error y el alias de campo, sin mapas locales ni `describeApiError`.

## Loading de navegación
- Loading de navegación: mecanismo compartido en `packages/ui/AGENTS.md`; reglas de rutas en `app/lib/skeleton-routes.ts` (`/registro` → `panel-form`, resto `generic`). Las páginas envuelven su contenido en `PendingMain` (`components/pending-main.tsx`), que consume `NavigationPendingContent`/`useNavigationPendingView`.
