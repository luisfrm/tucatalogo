import type { SlugCheckReason } from "@tucatalogo/types";

/**
 * Mapa único de copy en español para errores (`code`/`reason`) y éxito.
 *
 * Vive en `packages/shared` para que web, console y commercial resuelvan el
 * mismo contrato sin duplicar textos. Cada entrada puede declarar variantes
 * por app cuando el copy de una superficie es distinto; las apps nunca usan
 * el `message` crudo del API.
 */

export type ErrorCopyApp = "web" | "console" | "commercial";

type ErrorCopyEntry = string | Partial<Record<ErrorCopyApp, string>>;

export const DEFAULT_ERROR_COPY: Record<ErrorCopyApp, string> = {
  web: "No pudimos completar la acción. Inténtalo de nuevo.",
  console: "No pudimos completar la solicitud. Inténtalo de nuevo.",
  commercial: "No pudimos completar la solicitud. Inténtalo de nuevo.",
};

/**
 * Copy por `code`/`reason` del envelope `{error:{code,message,reason,details,requestId}}`
 * y por los motivos del slug-check (`empty`, `format`, `reserved`, `taken`, `quarantined`).
 */
export const ERROR_COPY: Readonly<Record<string, ErrorCopyEntry>> = {
  VALIDATION_ERROR: {
    web: "Revisa los datos del formulario.",
    console: "Revisa los datos del formulario.",
    commercial: "Revisa los datos del formulario.",
  },
  UNAUTHORIZED: {
    web: "Tu sesión caducó. Vuelve a iniciar sesión.",
    console: "Inicia sesión para continuar.",
  },
  INVALID_CREDENTIALS: {
    web: "Email o contraseña incorrectos.",
    console: "Email o contraseña incorrectos.",
    commercial: "Email o contraseña incorrectos.",
  },
  FORBIDDEN: {
    web: "No tienes permiso para esta acción.",
  },
  STORE_MISMATCH: {
    web: "Ese email no es el dueño de esta tienda.",
    console: "No tienes acceso a esta tienda.",
    commercial: "No tienes acceso a esta tienda.",
  },
  STORE_SUSPENDED_BY_ADMIN: {
    web: "La tienda fue suspendida por el equipo de TuCatálogo. No puedes reactivarla desde el panel.",
  },
  NOT_FOUND: {
    web: "No encontramos el elemento que buscabas.",
    console: "Recurso no encontrado.",
  },
  CONFLICT: {
    web: "Los datos coinciden con otro elemento existente.",
  },
  GONE: {
    web: "Este recurso ya no está disponible.",
    console: "El alta inicial ya se completó.",
  },
  RATE_LIMITED: {
    web: "Demasiados intentos. Espera unos minutos antes de volver a probar.",
    console: "Demasiados intentos. Inténtalo más tarde.",
    commercial: "Hiciste demasiadas solicitudes. Espera un minuto y vuelve a intentarlo.",
  },
  INTERNAL: {
    web: "El servicio no está disponible en este momento. Inténtalo de nuevo.",
    console: "Error interno. Inténtalo de nuevo.",
    commercial: "No pudimos completar la solicitud. Inténtalo de nuevo.",
  },
  STORAGE_ERROR: {
    web: "El servicio de imágenes no está disponible en este momento.",
    console: "No pudimos guardar los archivos. Inténtalo de nuevo.",
    commercial: "No pudimos completar la solicitud. Inténtalo de nuevo.",
  },
  SERVICE_UNAVAILABLE: {
    web: "El servicio no está disponible en este momento. Inténtalo de nuevo.",
    console: "Configuración incompleta en el servidor.",
    commercial: "El registro no está disponible ahora mismo. Inténtalo más tarde.",
  },
  SLUG_TAKEN: {
    web: "Ese identificador ya está en uso.",
    commercial: "Ese identificador acaba de ocuparse. Prueba con otro.",
  },
  CATEGORY_SLUG_TAKEN: {
    web: "Esa categoría ya existe en tu tienda.",
  },
  PRODUCT_SLUG_TAKEN: {
    web: "Ese identificador de producto ya está en uso.",
  },
  EMAIL_TAKEN: {
    web: "Ese correo ya está registrado.",
    commercial: "Ese email ya tiene una cuenta. Inicia sesión en tu panel o usa otro email.",
  },
  CATEGORY_NOT_FOUND: {
    web: "La categoría seleccionada no existe.",
    console: "La categoría no existe.",
  },
  THEME_UNAVAILABLE: {
    web: "El tema seleccionado no está disponible.",
    commercial: "Ese tema no está disponible. Elige otro.",
  },
  INVALID_PASSWORD: {
    web: "La contraseña no es correcta.",
    console: "La contraseña no es correcta.",
    commercial: "La contraseña no es correcta.",
  },
  CONFIRM_SLUG_MISMATCH: {
    web: "El identificador no coincide con el de tu tienda.",
    console: "El identificador no coincide con el de la tienda.",
  },
  LINK_LIMIT_REACHED: {
    web: "No puedes tener más de 10 enlaces.",
  },
  LINK_WHATSAPP_NUMBER_INVALID: {
    web: "Escribe el número de WhatsApp con código de país, sin + (entre 8 y 15 dígitos).",
  },
  LINK_USERNAME_INVALID: {
    web: "Escribe un usuario válido: letras, números, puntos o guion bajo, sin espacios.",
  },
  IMAGE_TYPE_INVALID: {
    web: "La imagen debe llegar en formato WebP.",
  },
  IMAGE_MISSING: {
    web: "Falta la imagen.",
  },
  IMAGE_TOO_LARGE: {
    web: "La imagen supera el máximo de 2 MB.",
  },
  IMAGE_DIMENSIONS_INVALID: {
    web: "Las dimensiones de la imagen no son válidas.",
  },
  IMAGE_LIMIT_REACHED: {
    web: "Ya alcanzaste el máximo de imágenes.",
  },
  FAVICON_TYPE_INVALID: {
    web: "El favicon debe llegar en formato PNG.",
  },
  FAVICON_MISSING: {
    web: "Falta el favicon generado a partir del logo.",
  },
  FAVICON_TOO_LARGE: {
    web: "El favicon supera el tamaño máximo permitido.",
  },
  FAVICON_DIMENSIONS_INVALID: {
    web: "Las dimensiones del favicon no son válidas.",
  },
  HERO_LIMIT_REACHED: {
    web: "Alcanzaste el máximo de slides.",
  },
  HERO_CTA_INCOMPLETE: {
    web: "El botón necesita texto y enlace, o ninguno de los dos.",
  },
  REORDER_MISMATCH: {
    web: "El orden cambió mientras editabas. Recarga e inténtalo de nuevo.",
  },
  OTP_COOLDOWN: {
    web: "Espera un momento antes de pedir otro código.",
    commercial: "Espera unos segundos antes de pedir otro código.",
  },
  RESET_LINK_INVALID: {
    web: "El enlace no es válido o caducó. Pide uno nuevo.",
  },
  MISSING_ID: {
    web: "No encontramos el elemento.",
  },
  CONFIRM_REQUIRED: {
    web: "Marca la confirmación para continuar.",
  },
  REORDER_EXTREME: {
    web: "El elemento ya está en el extremo.",
  },
  UNKNOWN_INTENT: {
    web: "Acción no reconocida.",
  },

  // Motivos del slug-check en vivo (commercial).
  empty: {
    commercial: "Escribe el identificador de tu tienda.",
  },
  format: {
    commercial:
      "Solo minúsculas, números y guiones; entre 2 y 63 caracteres, sin guion al final.",
  },
  reserved: {
    commercial: "Ese identificador está reservado. Prueba con otro.",
  },
  taken: {
    commercial: "Ese identificador ya está en uso. Prueba con otro.",
  },
  quarantined: {
    commercial: "Ese identificador no estará libre hasta dentro de un tiempo. Prueba con otro.",
  },

  // Motivos estables del API (`AUTH_REASONS` / `CATALOG_REASONS`).
  SLUG_RESERVED: {
    commercial: "Ese identificador está reservado. Prueba con otro.",
  },
  SLUG_QUARANTINED: {
    commercial:
      "Ese identificador no estará libre hasta dentro de un tiempo (90 días tras borrar una tienda). Prueba con otro.",
  },
  SLUG_FORMAT: {
    commercial: "El identificador solo admite minúsculas, números y guiones.",
  },
  STORE_SLUG_INVALID: {
    commercial: "El identificador no es válido. Revisa el formato.",
    console: "El identificador de la tienda no es válido.",
  },
  STORE_SLUG_MISSING: {
    console: "Falta el identificador de la tienda.",
  },
  STORE_NOT_FOUND: {
    console: "La tienda no existe.",
  },
  CONSOLE_STORE_NOT_FOUND: {
    console: "La tienda no existe.",
  },
  OTP_INVALID: {
    commercial: "El código no es correcto. Revisa los 6 dígitos.",
  },
  OTP_EXPIRED: {
    commercial: "El código caducó. Pide uno nuevo.",
  },
  OTP_ATTEMPTS_EXHAUSTED: {
    commercial: "Agotaste los intentos de este código. Pide uno nuevo.",
  },
  TURNSTILE_FAILED: {
    commercial: "No pudimos verificar que no eres un robot. Vuelve a intentarlo.",
  },
  CONFIG_MISSING: {
    commercial: "El registro no está disponible ahora mismo. Inténtalo más tarde.",
    console: "Configuración incompleta en el servidor.",
  },
  RESET_TOKEN_INVALID: {
    console: "El enlace no es válido o caducó. Pide uno nuevo.",
  },
  INIT_CONSUMED: {
    console: "El alta inicial ya se completó.",
  },
  TWO_FACTOR_REQUIRED: {
    console: "Falta el segundo factor.",
  },
  TWO_FACTOR_INVALID: {
    console: "El código de verificación no es válido.",
  },
  TWO_FACTOR_ALREADY_ENABLED: {
    console: "El 2FA ya está activo.",
  },
  TWO_FACTOR_NOT_ENABLED: {
    console: "La autenticación en dos pasos no está activa.",
  },
  TWO_FACTOR_SETUP_REQUIRED: {
    console: "Primero inicia la configuración del autenticador.",
  },
  ENROLLMENT_TOKEN_INVALID: {
    console: "El proceso de alta del 2FA caducó. Vuelve a empezar.",
  },

  // Store members, invitations, and role authorization (E03, issue #83).
  INVITATION_INVALID: {
    web: "La invitación no es válida. Pide una nueva al dueño de la tienda.",
  },
  INVITATION_EXPIRED: {
    web: "La invitación caducó. Pide al dueño de la tienda que la reenvíe.",
  },
  INVITATION_ALREADY_USED: {
    web: "Esta invitación ya fue usada. Inicia sesión con tu cuenta.",
  },
  INVITATION_REVOKED: {
    web: "Esta invitación fue cancelada por el dueño de la tienda.",
  },
  INVITATION_NOT_FOUND: {
    web: "No encontramos esa invitación.",
  },
  INVITATION_PENDING: {
    web: "Ya existe una invitación pendiente para ese correo.",
  },
  EMAIL_BELONGS_TO_OTHER_STORE: {
    web: "Ese correo ya pertenece a otra tienda. Usa otro correo.",
  },
  ALREADY_STORE_MEMBER: {
    web: "Esa persona ya forma parte del equipo de esta tienda.",
  },
  ROLE_FORBIDDEN: {
    web: "Tu rol no tiene permiso para realizar esta acción.",
  },
  MEMBER_NOT_FOUND: {
    web: "No encontramos a ese miembro en la tienda.",
  },
  OWNER_ROLE_IMMUTABLE: {
    web: "No puedes modificar ni expulsar al dueño de la tienda.",
  },
};

/** Copy de éxito del panel (también usado por el `?ok=` de flujos que navegan). */
export const SUCCESS_COPY: Readonly<Record<string, string>> = {
  "store-saved": "Datos de la tienda guardados.",
  "logo-updated": "Logo actualizado.",
  "logo-deleted": "Logo eliminado.",
  "store-suspended": "La tienda quedó suspendida. El catálogo público muestra 404.",
  "store-reactivated": "La tienda volvió a estar activa.",
  "product-created": "Producto creado.",
  "product-updated": "Producto actualizado.",
  "product-deleted": "Producto eliminado del catálogo.",
  "product-status": "Visibilidad del producto actualizada.",
  "product-reordered": "Orden de productos actualizado.",
  "image-uploaded": "Imagen añadida.",
  "image-deleted": "Imagen eliminada.",
  "image-updated": "Texto alternativo actualizado.",
  "images-reordered": "Orden de imágenes actualizado.",
  "category-created": "Categoría creada.",
  "category-updated": "Categoría actualizada.",
  "category-deleted": "Categoría eliminada. Sus productos quedaron sin categoría.",
  "category-reordered": "Orden de categorías actualizado.",
  "hero-created": "Slide añadido al hero.",
  "hero-updated": "Slide actualizado.",
  "hero-deleted": "Slide eliminado.",
  "hero-reordered": "Orden del hero actualizado.",
  "hero-images-updated": "Imágenes del slide reemplazadas.",
  "link-created": "Enlace añadido a la página de inicio.",
  "link-updated": "Enlace actualizado.",
  "link-deleted": "Enlace eliminado.",
  "link-reordered": "Orden de los enlaces actualizado.",
  "password-reset": "Contraseña actualizada. Inicia sesión con la nueva.",
  "forgot-sent":
    "Si ese correo tiene una cuenta en esta tienda, recibirás un enlace para restablecer la contraseña. El enlace caduca en 30 minutos.",
  "member-invited": "Invitación enviada.",
  "invitation-resent": "Invitación reenviada.",
  "invitation-revoked": "Invitación cancelada.",
  "invitation-accepted": "Invitación aceptada. Ya tienes acceso al panel.",
  "member-role-updated": "Rol del miembro actualizado.",
  "member-removed": "Miembro expulsado de la tienda.",
};

/** Campo del formulario al que pertenece cada `reason` de registro. */
export const REASON_FIELDS: Readonly<Record<string, string>> = {
  SLUG_TAKEN: "slug",
  SLUG_RESERVED: "slug",
  SLUG_QUARANTINED: "slug",
  SLUG_FORMAT: "slug",
  STORE_SLUG_INVALID: "slug",
  EMAIL_TAKEN: "email",
  OTP_INVALID: "code",
  OTP_EXPIRED: "code",
  OTP_ATTEMPTS_EXHAUSTED: "code",
  TURNSTILE_FAILED: "turnstileToken",
  THEME_UNAVAILABLE: "theme",
};

/** El API nombra los campos como su contrato; el formulario usa sus ids. */
export const DETAIL_FIELD_ALIASES: Readonly<Record<string, string>> = {
  themeId: "theme",
};

/** Enfriamiento documentado del OTP (PLAN §7.3). */
export const OTP_COOLDOWN_SECONDS = 60;

export function defaultErrorCopy(app: ErrorCopyApp): string {
  return DEFAULT_ERROR_COPY[app];
}

function copyForEntry(entry: ErrorCopyEntry | undefined, app: ErrorCopyApp): string | undefined {
  if (!entry) return undefined;
  if (typeof entry === "string") return entry;
  return entry[app];
}

export interface ResolveErrorCopyOptions {
  app: ErrorCopyApp;
  code?: string | null;
  reason?: string | null;
  fallback?: string;
}

/** Resuelve el copy en español por `reason` (prioridad) y luego por `code`. */
export function resolveErrorCopy(options: ResolveErrorCopyOptions): string {
  const { app, code, reason, fallback } = options;
  if (reason) {
    const fromReason = copyForEntry(ERROR_COPY[reason], app);
    if (fromReason) return fromReason;
  }
  if (code) {
    const fromCode = copyForEntry(ERROR_COPY[code], app);
    if (fromCode) return fromCode;
  }
  return fallback ?? defaultErrorCopy(app);
}

export function resolveSuccessCopy(code: string | null | undefined): string | null {
  if (!code) return null;
  return SUCCESS_COPY[code] ?? null;
}

export function resolveSlugCheckCopy(reason: SlugCheckReason): string {
  return (
    copyForEntry(ERROR_COPY[reason], "commercial") ??
    defaultErrorCopy("commercial")
  );
}

export function reasonField(reason: string | null | undefined): string | undefined {
  if (!reason) return undefined;
  return REASON_FIELDS[reason];
}

export interface FieldErrorDetail {
  path: string;
  message: string;
}

export interface ResolveFieldErrorsInput {
  fieldErrors?: Readonly<Record<string, string>> | null;
  details?: readonly FieldErrorDetail[] | null;
  aliases?: Readonly<Record<string, string>>;
}

/** Devuelve `campo → mensaje` (primer mensaje por campo), sin claves vacías. */
export function resolveFieldErrors(input: ResolveFieldErrorsInput): Record<string, string> {
  const errors: Record<string, string> = {};
  const alias = (path: string) => input.aliases?.[path] ?? path;

  if (input.fieldErrors) {
    for (const [rawKey, value] of Object.entries(input.fieldErrors)) {
      const key = alias(rawKey);
      if (key && typeof value === "string" && value.length > 0 && !(key in errors)) {
        errors[key] = value;
      }
    }
  }

  for (const detail of input.details ?? []) {
    const key = alias(detail.path);
    if (key && typeof detail.message === "string" && detail.message.length > 0 && !(key in errors)) {
      errors[key] = detail.message;
    }
  }

  return errors;
}

export interface SignupApiErrorLike {
  status: number;
  code: string;
  /** Solo forma del contrato: nunca se pinta crudo. */
  message: string;
  reason?: string;
  details?: readonly FieldErrorDetail[];
  requestId?: string;
}

export interface SignupApiErrorDescription {
  message: string;
  errors: Record<string, string>;
  reason?: string;
  retryAfterSeconds?: number;
}

/** Traducción del error del API para el registro de commercial. */
export function resolveSignupApiError(error: SignupApiErrorLike): SignupApiErrorDescription {
  const message = resolveErrorCopy({
    app: "commercial",
    code: error.code,
    reason: error.reason,
  });
  const errors = resolveFieldErrors({
    details: error.details,
    aliases: DETAIL_FIELD_ALIASES,
  });
  const field = reasonField(error.reason);
  if (field && !errors[field]) {
    errors[field] = message;
  }
  const retryAfterSeconds =
    error.reason === "OTP_COOLDOWN" || error.code === "RATE_LIMITED"
      ? OTP_COOLDOWN_SECONDS
      : undefined;

  return {
    message,
    errors,
    ...(error.reason ? { reason: error.reason } : {}),
    ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
  };
}

export interface ConsoleApiErrorShape {
  status: number;
  code?: string;
  reason?: string;
  retryAfterSeconds?: number;
}

/** Copy para console; los 429 añaden la espera cuando está disponible. */
export function resolveConsoleApiError(
  shape: ConsoleApiErrorShape | null | undefined,
  fallback?: string,
): string {
  if (!shape) return fallback ?? defaultErrorCopy("console");
  const code = shape.code ?? (shape.status === 429 ? "RATE_LIMITED" : null);
  let message = resolveErrorCopy({
    app: "console",
    code,
    reason: shape.reason,
    fallback: fallback ?? defaultErrorCopy("console"),
  });
  if (shape.status === 429 && shape.retryAfterSeconds) {
    message = `${message} Vuelve a intentarlo en ${shape.retryAfterSeconds} s.`;
  }
  return message;
}
