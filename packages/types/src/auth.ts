import { z } from "zod";

import { storeSlugSchema } from "./slug";
import { currencySchema, storeRoleSchema, storeStatusSchema } from "./store";

/**
 * Contratos de autenticación (PLAN §4.5 A/B/C/F, §7 y §8.2).
 *
 * Los mismos schemas los usan los loaders/actions de los frontends y el API:
 * una sola fuente de verdad para email, contraseña, OTP y payload de registro.
 * Ninguno de estos objetos transporta tokens ni contraseñas hasheadas hacia el
 * cliente.
 */

/** Normaliza el email igual que Better Auth (trim + minúsculas). */
export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email("Introduce un email válido"));

/** Contraseña: 8–128 caracteres (límites de Better Auth). */
export const passwordSchema = z
  .string()
  .min(8, "La contraseña debe tener al menos 8 caracteres")
  .max(128, "La contraseña es demasiado larga");

/** Código OTP de 6 dígitos. */
export const otpCodeSchema = z
  .string()
  .trim()
  .regex(/^\d{6}$/, "El código tiene 6 dígitos");

/** Slug de tienda tal como lo escribe el usuario (se normaliza en servidor). */
export const slugInputSchema = z.string().trim().min(1).max(80);

/** Identificador de tema: se valida contra `@tucatalogo/themes` en el service. */
export const themeIdSchema = z.string().trim().min(1).max(40);

/**
 * Color de marca `#RRGGBB`. Legado: el color no es customizable (lo fija el
 * tema) y ya no forma parte de ningún contrato de entrada/salida.
 */
export const hexColorSchema = z
  .string()
  .trim()
  .regex(/^#[0-9a-fA-F]{6}$/, "El color debe ser un hex #RRGGBB");

/** WhatsApp en E.164 sin `+` (ej. `584121234567`). */
export const whatsappNumberSchema = z
  .string()
  .trim()
  .regex(/^\d{8,15}$/, "El WhatsApp debe llevar código de país, sin +");

/** `GET /auth/store/slug-check?slug=`. */
export const slugCheckInputSchema = z.object({ slug: slugInputSchema });

export const SLUG_CHECK_REASONS = [
  "empty",
  "format",
  "reserved",
  "taken",
  "quarantined",
] as const;

export const slugCheckReasonSchema = z.enum(SLUG_CHECK_REASONS);
export type SlugCheckReason = z.infer<typeof slugCheckReasonSchema>;

export const slugCheckResponseSchema = z.object({
  slug: z.string(),
  available: z.boolean(),
  reason: slugCheckReasonSchema.nullable(),
  /** Enlaces sugeridos cuando el slug está disponible. */
  links: z
    .object({ storefront: z.string(), panel: z.string() })
    .nullable(),
});
export type SlugCheckResponse = z.infer<typeof slugCheckResponseSchema>;

/** `POST /auth/store/signup/otp`. */
export const signupOtpSchema = z.object({
  email: emailSchema,
  slug: storeSlugSchema,
  turnstileToken: z.string().trim().min(1, "Falta la verificación anti-bot"),
});
export type SignupOtpInput = z.infer<typeof signupOtpSchema>;

/** `POST /auth/store/signup/otp` response (202). */
export const signupOtpResponseSchema = z.object({
  ok: z.boolean(),
  resendAfterSeconds: z.number().int(),
  expiresInMinutes: z.number().int(),
});
export type SignupOtpResponse = z.infer<typeof signupOtpResponseSchema>;

/** `GET /auth/console/init-status` response. */
export const consoleInitStatusSchema = z.object({
  available: z.boolean(),
});
export type ConsoleInitStatus = z.infer<typeof consoleInitStatusSchema>;

/** Respuesta genérica `{ ok: true }` (p. ej. forgot password). */
export const okResponseSchema = z.object({
  ok: z.boolean(),
});
export type OkResponse = z.infer<typeof okResponseSchema>;

/** `POST /auth/store/signup`: el payload completo del paso 1 + el código. */
export const signupSchema = z.strictObject({
  name: z.string().trim().min(2, "Escribe tu nombre").max(80),
  email: emailSchema,
  password: passwordSchema,
  storeName: z.string().trim().min(2, "Escribe el nombre de la tienda").max(80),
  slug: storeSlugSchema,
  currency: currencySchema,
  themeId: themeIdSchema,
  whatsappNumber: whatsappNumberSchema.optional(),
  code: otpCodeSchema,
});
export type SignupInput = z.infer<typeof signupSchema>;

/** Resumen de tienda y de usuario que devuelve el API (sin tokens). */
export const authUserSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
});
export type AuthUser = z.infer<typeof authUserSchema>;

export const storeSummarySchema = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  status: storeStatusSchema,
});
export type StoreSummary = z.infer<typeof storeSummarySchema>;

export const signupResponseSchema = z.object({
  user: authUserSchema,
  store: storeSummarySchema,
  links: z.object({ storefront: z.string(), panel: z.string() }),
});
export type SignupResponse = z.infer<typeof signupResponseSchema>;

/** `POST /auth/store/login`. */
export const storeLoginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Escribe tu contraseña").max(128),
});
export type StoreLoginInput = z.infer<typeof storeLoginSchema>;

export const storeSessionResponseSchema = z.object({
  user: authUserSchema,
  store: storeSummarySchema,
  /** Authenticated member role for this store (populated by API in #84). */
  role: storeRoleSchema.optional(),
  expiresAt: z.string(),
});
export type StoreSessionResponse = z.infer<typeof storeSessionResponseSchema>;

/** `POST /auth/{store,console}/password/forgot`. */
export const forgotPasswordSchema = z.object({ email: emailSchema });
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;

/** `POST /auth/{store,console}/password/reset`. */
export const resetPasswordSchema = z.object({
  token: z.string().trim().min(1),
  password: passwordSchema,
});
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

/**
 * Console admin summary returned by auth endpoints (never exposes tokens).
 */
export const adminUserSchema = authUserSchema.extend({
  twoFactorEnabled: z.boolean(),
});
export type AdminUser = z.infer<typeof adminUserSchema>;

/**
 * `POST /auth/console/init` (one-time).
 *
 * Protected externally by Cloudflare Access on `/init`. The API enforces
 * one-time creation (410 afterwards), IP rate limiting, and atomic creation.
 */
export const consoleInitSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: emailSchema,
  password: passwordSchema,
});
export type ConsoleInitInput = z.infer<typeof consoleInitSchema>;

export const consoleInitResponseSchema = z.object({
  admin: adminUserSchema,
});
export type ConsoleInitResponse = z.infer<typeof consoleInitResponseSchema>;

/** `POST /auth/console/login`. */
export const consoleLoginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Escribe tu contraseña").max(128),
});
export type ConsoleLoginInput = z.infer<typeof consoleLoginSchema>;

export const consoleLoginResponseSchema = z.object({
  admin: adminUserSchema.nullable(),
  twoFactorRequired: z.boolean(),
});
export type ConsoleLoginResponse = z.infer<typeof consoleLoginResponseSchema>;

/**
 * `POST /auth/console/2fa/enable`: initiates optional 2FA setup for an
 * authenticated console admin after verifying their current password.
 */
export const twoFactorEnableSchema = z.object({
  password: z.string().min(1, "Escribe tu contraseña").max(128),
});
export type TwoFactorEnableInput = z.infer<typeof twoFactorEnableSchema>;

export const twoFactorEnableResponseSchema = z.object({
  totpUri: z.string(),
  /** Standard 32-char Base32 secret for manual entry (e.g. Microsoft Authenticator). */
  secret: z.string(),
  issuer: z.string(),
  account: z.string(),
  backupCodes: z.array(z.string()),
});
export type TwoFactorEnableResponse = z.infer<typeof twoFactorEnableResponseSchema>;

/**
 * `POST /auth/console/2fa/confirm`: confirms the first 6-digit TOTP code from
 * Settings before activating 2FA on the admin account.
 */
export const twoFactorConfirmSchema = z.object({
  code: otpCodeSchema,
});
export type TwoFactorConfirmInput = z.infer<typeof twoFactorConfirmSchema>;

/**
 * `POST /auth/console/2fa/disable`: disables optional 2FA after verifying the
 * admin's current password.
 */
export const twoFactorDisableSchema = z.object({
  password: z.string().min(1, "Escribe tu contraseña").max(128),
});
export type TwoFactorDisableInput = z.infer<typeof twoFactorDisableSchema>;

/**
 * `POST /auth/console/2fa/verify`: completes login 2FA challenge (TOTP or
 * single-use backup code) using the `console.two_factor` challenge cookie.
 */
export const twoFactorVerifySchema = z.object({
  code: z.string().trim().min(6).max(40),
  type: z.enum(["totp", "backup"]).default("totp"),
});
export type TwoFactorVerifyInput = z.infer<typeof twoFactorVerifySchema>;

export const adminSessionResponseSchema = z.object({
  admin: adminUserSchema,
  expiresAt: z.string(),
});
export type AdminSessionResponse = z.infer<typeof adminSessionResponseSchema>;
