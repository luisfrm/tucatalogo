/**
 * Servicio de la tienda (PLAN §4.5 G/H, §6.5, §8.2).
 *
 * Reglas que viven aquí y no en el route:
 * - el estado (`status` + `suspendedBy`) manda en la suspensión/reactivación;
 * - eliminar es R2 primero y luego D1 en un batch (si R2 falla, no se toca D1);
 * - leer una tienda con tema/moneda/color corruptos es 500 + log, nunca un
 *   valor por defecto (PLAN §12).
 */
import type { Database, Store } from "@tucatalogo/db";
import { COLOR_MODES, CURRENCIES, type ColorMode, type Currency, type StoreRole } from "@tucatalogo/types";
import type {
  PanelDeleteStoreInput,
  PanelStore,
  PanelStoreLogoResponse,
  PanelStoreUpdateInput,
  PublicStore,
} from "@tucatalogo/types";
import { getSlugRejectionReason, normalizeSlugInput } from "@tucatalogo/shared";
import { isThemeImplemented } from "@tucatalogo/themes";

import { getStoreAuth } from "../auth";
import { AuthEndpointError, callAuthEndpoint, toAuthHeaders } from "../auth/shared";
import {
  AUDIT_ACTIONS,
  CATALOG_MESSAGES,
  CATALOG_REASONS,
  MEDIA_CONTENT_TYPE,
  MEDIA_PNG_CONTENT_TYPE,
  SLUG_QUARANTINE_DAYS,
} from "../constants/catalog";
import type { Env } from "../env";
import { AppError } from "../errors";
import type { ImageUpload } from "../libs/media";
import {
  storeAppleTouchIconObject,
  storeFaviconObject,
  storeLogoObject,
} from "../libs/media";
import { findStoreUserById } from "../repositories/auth-store";
import { listStoreMembers } from "../repositories/members";
import {
  deleteStoreRows,
  getStoreById,
  getStoreBySlug,
  getStoreOwnerEmail,
  getStoreWithOwner,
  updateStoreLogoKeys,
  updateStoreSettings,
  updateStoreSuspension,
} from "../repositories/store";
import { recordAudit } from "./audit";
import { assertCatalogRateLimit } from "./catalog-rate-limit";
import { removeMediaObjects, removeStoreMedia, storeMediaObject, toMediaUrl } from "./media";

export interface StoreOwner {
  id: string;
  email: string;
  name: string;
}

export interface StoreContext {
  store: Store;
  actor: StoreOwner;
  role: StoreRole;
  requestId?: string;
}

async function resolveStoreOwner(db: Database, context: StoreContext): Promise<StoreOwner> {
  if (context.actor.id === context.store.ownerId) {
    return context.actor;
  }
  const owner = await findStoreUserById(db, context.store.ownerId);
  if (!owner) {
    console.error(
      JSON.stringify({
        level: "error",
        ...(context.requestId ? { requestId: context.requestId } : {}),
        message: "Store owner account missing in D1",
        storeId: context.store.id,
      }),
    );
    throw new AppError("INTERNAL", "Error interno. Inténtalo de nuevo.");
  }
  return { id: owner.id, email: owner.email, name: owner.name };
}

function iso(value: Date | null): string | null {
  return value ? value.toISOString() : null;
}

/**
 * Comprueba que lo leído de D1 es representable. Corrupción = 500 + log
 * (PLAN §12); jamás se aplica un tema, color o moneda por defecto.
 */
export function assertStoreReadable(store: Store): void {
  if (!isThemeImplemented(store.themeId)) {
    console.error(
      JSON.stringify({
        level: "error",
        message: "Tema desconocido en D1",
        storeId: store.id,
        themeId: store.themeId,
      }),
    );
    throw new AppError("INTERNAL", "La configuración de la tienda no es válida.");
  }
  if (!(CURRENCIES as readonly string[]).includes(store.currency)) {
    console.error(
      JSON.stringify({
        level: "error",
        message: "Moneda desconocida en D1",
        storeId: store.id,
        currency: store.currency,
      }),
    );
    throw new AppError("INTERNAL", "La configuración de la tienda no es válida.");
  }
  if (!(COLOR_MODES as readonly string[]).includes(store.colorModeDefault)) {
    console.error(
      JSON.stringify({
        level: "error",
        message: "Modo de color desconocido en D1",
        storeId: store.id,
        colorModeDefault: store.colorModeDefault,
      }),
    );
    throw new AppError("INTERNAL", "La configuración de la tienda no es válida.");
  }
  if (!/^#[0-9a-fA-F]{6}$/.test(store.primaryColor)) {
    console.error(
      JSON.stringify({
        level: "error",
        message: "Color principal inválido en D1",
        storeId: store.id,
      }),
    );
    throw new AppError("INTERNAL", "La configuración de la tienda no es válida.");
  }
}

/** Datos públicos de una tienda `active`. */
export function toPublicStore(env: Env, store: Store): PublicStore {
  assertStoreReadable(store);
  return {
    slug: store.slug,
    name: store.name,
    themeId: store.themeId,
    address: store.address,
    phone: store.phone,
    bio: store.bio,
    colorModeDefault: store.colorModeDefault as ColorMode,
    currency: store.currency as Currency,
    whatsappNumber: store.whatsappNumber,
    whatsappMessageTemplate: store.whatsappMessageTemplate,
    logoUrl: toMediaUrl(env, store.logoKey),
    faviconUrl: toMediaUrl(env, store.faviconKey),
    appleTouchIconUrl: toMediaUrl(env, store.appleTouchIconKey),
    updatedAt: store.updatedAt.toISOString(),
  };
}

/**
 * Resuelve la tienda pública por slug. Formato inválido, inexistente,
 * suspendida o eliminada devuelven el **mismo** 404 sin revelar el motivo.
 */
export async function getActiveStore(db: Database, rawSlug: string): Promise<Store> {
  const slug = normalizeSlugInput(rawSlug);
  if (getSlugRejectionReason(slug) !== null) {
    throw new AppError("NOT_FOUND", CATALOG_MESSAGES.storeUnavailable);
  }

  const store = await getStoreBySlug(db, slug);
  if (!store || store.status !== "active") {
    throw new AppError("NOT_FOUND", CATALOG_MESSAGES.storeUnavailable);
  }
  return store;
}

export async function getPublicStore(
  env: Env,
  db: Database,
  rawSlug: string,
): Promise<{ store: Store; data: PublicStore }> {
  const store = await getActiveStore(db, rawSlug);
  return { store, data: toPublicStore(env, store) };
}

export function toPanelStore(
  env: Env,
  store: Store,
  owner: StoreOwner,
  role?: StoreRole,
): PanelStore {
  assertStoreReadable(store);
  return {
    id: store.id,
    slug: store.slug,
    name: store.name,
    status: store.status,
    suspendedBy: store.suspendedBy,
    suspendedReason: store.suspendedReason,
    suspendedAt: iso(store.suspendedAt),
    themeId: store.themeId,
    address: store.address,
    phone: store.phone,
    bio: store.bio,
    colorModeDefault: store.colorModeDefault as ColorMode,
    currency: store.currency as Currency,
    whatsappNumber: store.whatsappNumber,
    whatsappMessageTemplate: store.whatsappMessageTemplate,
    logoKey: store.logoKey,
    logoUrl: toMediaUrl(env, store.logoKey),
    faviconKey: store.faviconKey,
    faviconUrl: toMediaUrl(env, store.faviconKey),
    appleTouchIconKey: store.appleTouchIconKey,
    appleTouchIconUrl: toMediaUrl(env, store.appleTouchIconKey),
    plan: store.plan,
    owner: { id: owner.id, email: owner.email, name: owner.name },
    ...(role ? { role } : {}),
    createdAt: store.createdAt.toISOString(),
    updatedAt: store.updatedAt.toISOString(),
  };
}

export async function getPanelStore(
  env: Env,
  db: Database,
  storeId: string,
  role?: StoreRole,
): Promise<PanelStore> {
  const context = await getStoreWithOwner(db, storeId);
  if (!context) {
    throw new AppError("NOT_FOUND", CATALOG_MESSAGES.storeNotFound);
  }
  return toPanelStore(env, context.store, context.owner, role);
}

/** Cadena vacía o solo espacios se guarda como `null` (regla del service). */
function normalizeNullableText(value: string | null): string | null {
  if (value === null) return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

/** `PATCH /panel/store`: tema validado al escribir (400 si no existe). */
export async function updatePanelStore(
  env: Env,
  db: Database,
  context: StoreContext,
  input: PanelStoreUpdateInput,
): Promise<PanelStore> {
  if (input.themeId !== undefined && !isThemeImplemented(input.themeId)) {
    throw new AppError(
      "VALIDATION_ERROR",
      "Ese tema no está disponible.",
      [{ path: "themeId", message: "Tema desconocido" }],
      "THEME_UNAVAILABLE",
    );
  }

  const updated = await updateStoreSettings(
    db,
    context.store.id,
    {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.themeId !== undefined ? { themeId: input.themeId } : {}),
      ...(input.address !== undefined
        ? { address: normalizeNullableText(input.address) }
        : {}),
      ...(input.phone !== undefined ? { phone: normalizeNullableText(input.phone) } : {}),
      ...(input.bio !== undefined ? { bio: normalizeNullableText(input.bio) } : {}),
      ...(input.colorModeDefault !== undefined
        ? { colorModeDefault: input.colorModeDefault as ColorMode }
        : {}),
      ...(input.currency !== undefined ? { currency: input.currency as Currency } : {}),
      ...(input.whatsappNumber !== undefined ? { whatsappNumber: input.whatsappNumber } : {}),
      ...(input.whatsappMessageTemplate !== undefined
        ? { whatsappMessageTemplate: input.whatsappMessageTemplate }
        : {}),
    },
    new Date(),
  );

  if (!updated) {
    throw new AppError("NOT_FOUND", CATALOG_MESSAGES.storeNotFound);
  }
  const owner = await resolveStoreOwner(db, context);
  return toPanelStore(env, updated, owner, context.role);
}

export interface StoreLogoUploads {
  logo: ImageUpload;
  favicon: ImageUpload;
  appleTouchIcon?: ImageUpload;
}

function nonNullKeys(keys: ReadonlyArray<string | null | undefined>): string[] {
  return keys.filter((key): key is string => Boolean(key));
}

/** Uploads the store logo and derived PNG favicons to R2 and updates D1 atomically. */
export async function uploadStoreLogo(
  env: Env,
  db: Database,
  context: StoreContext,
  uploads: StoreLogoUploads,
): Promise<PanelStoreLogoResponse> {
  const logoKey = storeLogoObject(context.store.id);
  const faviconKey = storeFaviconObject(context.store.id);
  const appleTouchIconKey = uploads.appleTouchIcon
    ? storeAppleTouchIconObject(context.store.id)
    : null;

  const uploadedKeys: string[] = [];
  try {
    await storeMediaObject(env, logoKey, uploads.logo.bytes, MEDIA_CONTENT_TYPE);
    uploadedKeys.push(logoKey);
    await storeMediaObject(env, faviconKey, uploads.favicon.bytes, MEDIA_PNG_CONTENT_TYPE);
    uploadedKeys.push(faviconKey);
    if (appleTouchIconKey && uploads.appleTouchIcon) {
      await storeMediaObject(
        env,
        appleTouchIconKey,
        uploads.appleTouchIcon.bytes,
        MEDIA_PNG_CONTENT_TYPE,
      );
      uploadedKeys.push(appleTouchIconKey);
    }
  } catch (error) {
    await removeMediaObjects(env, uploadedKeys);
    throw error;
  }

  const updated = await updateStoreLogoKeys(
    db,
    context.store.id,
    { logoKey, faviconKey, appleTouchIconKey },
    new Date(),
  );
  if (!updated) {
    await removeMediaObjects(env, uploadedKeys);
    throw new AppError("INTERNAL", "No pudimos guardar el logo.");
  }

  const previousKeys = nonNullKeys([
    context.store.logoKey,
    context.store.faviconKey,
    context.store.appleTouchIconKey,
  ]).filter((key) => !uploadedKeys.includes(key));
  if (previousKeys.length > 0) {
    await removeMediaObjects(env, previousKeys);
  }

  const logoUrl = toMediaUrl(env, logoKey);
  const faviconUrl = toMediaUrl(env, faviconKey);
  const appleTouchIconUrl = toMediaUrl(env, appleTouchIconKey);
  if (!logoUrl || !faviconUrl) {
    throw new AppError("INTERNAL", "No pudimos construir la URL del logo.");
  }
  return {
    logoKey,
    logoUrl,
    faviconKey,
    faviconUrl,
    appleTouchIconKey,
    appleTouchIconUrl,
  };
}

/** Delete the store logo and derived favicons from R2 strictly before clearing D1 keys. */
export async function deleteStoreLogo(
  env: Env,
  db: Database,
  context: StoreContext,
): Promise<PanelStore> {
  const keys = nonNullKeys([
    context.store.logoKey,
    context.store.faviconKey,
    context.store.appleTouchIconKey,
  ]);
  if (keys.length > 0) {
    await removeMediaObjects(env, keys);
  }
  const updated = await updateStoreLogoKeys(
    db,
    context.store.id,
    { logoKey: null, faviconKey: null, appleTouchIconKey: null },
    new Date(),
  );
  if (!updated) {
    throw new AppError("NOT_FOUND", CATALOG_MESSAGES.storeNotFound);
  }
  const owner = await resolveStoreOwner(db, context);
  return toPanelStore(env, updated, owner, context.role);
}

/** `POST /panel/store/suspend`: solo el dueño; nunca pisa una suspensión admin. */
export async function suspendStoreByOwner(
  env: Env,
  db: Database,
  context: StoreContext,
  reason: string | undefined,
): Promise<PanelStore> {
  if (context.store.suspendedBy === "admin") {
    throw new AppError(
      "FORBIDDEN",
      CATALOG_MESSAGES.suspendedByAdmin,
      undefined,
      CATALOG_REASONS.suspendedByAdmin,
    );
  }

  const now = new Date();
  const updated = await updateStoreSuspension(
    db,
    context.store.id,
    {
      status: "suspended",
      suspendedBy: "owner",
      suspendedReason: reason ?? null,
      suspendedAt: context.store.suspendedAt ?? now,
    },
    now,
  );
  if (!updated) throw new AppError("NOT_FOUND", CATALOG_MESSAGES.storeNotFound);

  await recordAudit(db, {
    actorType: "owner",
    actorId: context.actor.id,
    storeId: context.store.id,
    storeSlug: context.store.slug,
    action: AUDIT_ACTIONS.storeSuspend,
    targetType: "store",
    targetId: context.store.id,
    metadata: { reason: reason ?? null, source: "panel" },
  });

  const owner = await resolveStoreOwner(db, context);
  return toPanelStore(env, updated, owner, context.role);
}

/** `POST /panel/store/reactivate`: solo si la suspensión fue del dueño. */
export async function reactivateStoreByOwner(
  env: Env,
  db: Database,
  context: StoreContext,
): Promise<PanelStore> {
  if (context.store.status === "active") {
    await recordAudit(db, {
      actorType: "owner",
      actorId: context.actor.id,
      storeId: context.store.id,
      storeSlug: context.store.slug,
      action: AUDIT_ACTIONS.storeReactivate,
      targetType: "store",
      targetId: context.store.id,
      metadata: { source: "panel", alreadyActive: true },
    });
    const owner = await resolveStoreOwner(db, context);
    return toPanelStore(env, context.store, owner, context.role);
  }
  if (context.store.suspendedBy === "admin") {
    throw new AppError(
      "FORBIDDEN",
      CATALOG_MESSAGES.suspendedByAdmin,
      undefined,
      CATALOG_REASONS.suspendedByAdmin,
    );
  }

  const now = new Date();
  const updated = await updateStoreSuspension(
    db,
    context.store.id,
    { status: "active", suspendedBy: null, suspendedReason: null, suspendedAt: null },
    now,
  );
  if (!updated) throw new AppError("NOT_FOUND", CATALOG_MESSAGES.storeNotFound);

  await recordAudit(db, {
    actorType: "owner",
    actorId: context.actor.id,
    storeId: context.store.id,
    storeSlug: context.store.slug,
    action: AUDIT_ACTIONS.storeReactivate,
    targetType: "store",
    targetId: context.store.id,
    metadata: { source: "panel", previousSuspendedBy: context.store.suspendedBy },
  });

  const owner = await resolveStoreOwner(db, context);
  return toPanelStore(env, updated, owner, context.role);
}

export interface DeleteActor {
  type: "owner" | "admin";
  id: string;
  /** Motivo/resultado acotado para `audit_log` (sin PII). */
  metadata?: Record<string, unknown>;
}

/**
 * Hard delete (PLAN §4.5 H / §6.13): validates owner/members in D1, deletes R2
 * by prefix, and only then deletes D1 rows in a single atomic batch (children ->
 * invitations -> members -> sessions/accounts/verifications -> store ->
 * store_users -> slug quarantine -> audit). An R2 failure aborts with 502 without
 * touching D1.
 */
export async function hardDeleteStore(
  env: Env,
  db: Database,
  store: Store,
  actor: DeleteActor,
): Promise<void> {
  const [ownerEmail, memberRows] = await Promise.all([
    getStoreOwnerEmail(db, store.ownerId),
    listStoreMembers(db, store.id),
  ]);
  if (!ownerEmail) {
    console.error(
      JSON.stringify({
        level: "error",
        message: "Tienda sin cuenta de dueño en D1",
        storeId: store.id,
      }),
    );
    throw new AppError("INTERNAL", "No pudimos eliminar la tienda.");
  }

  const membersById = new Map<string, string>([[store.ownerId, ownerEmail]]);
  for (const member of memberRows) {
    membersById.set(member.userId, member.email);
  }
  const members = Array.from(membersById, ([userId, email]) => ({ userId, email }));

  const removedObjects = await removeStoreMedia(env, store.id);

  const now = new Date();
  await deleteStoreRows(db, {
    storeId: store.id,
    slug: store.slug,
    members,
    now,
    reservation: {
      id: crypto.randomUUID(),
      reservedUntil: new Date(now.getTime() + SLUG_QUARANTINE_DAYS * 24 * 60 * 60 * 1000),
      createdAt: now,
    },
    audit: {
      id: crypto.randomUUID(),
      actorType: actor.type,
      actorId: actor.id,
      action: AUDIT_ACTIONS.storeDelete,
      metadata: JSON.stringify({ objects: removedObjects, ...actor.metadata }),
      createdAt: now,
    },
  });
}

/**
 * `DELETE /panel/store`: reautentica con Better Auth (sin crear sesión) antes
 * de borrar. Verifica también el slug escrito por el dueño.
 */
export async function deleteStoreByOwner(
  env: Env,
  db: Database,
  context: StoreContext,
  input: PanelDeleteStoreInput,
  request: Request,
  clientIp: string,
): Promise<void> {
  // Anti-abuso antes de tocar scrypt o R2 (B4). Sujeto = id de tienda.
  await assertCatalogRateLimit(db, "storeDeleteByOwner", context.store.id);

  if (input.confirmSlug.trim().toLowerCase() !== context.store.slug) {
    throw new AppError(
      "VALIDATION_ERROR",
      CATALOG_MESSAGES.confirmSlugMismatch,
      [{ path: "confirmSlug", message: CATALOG_MESSAGES.confirmSlugMismatch }],
      CATALOG_REASONS.confirmSlugMismatch,
    );
  }

  const auth = getStoreAuth(env);
  let verified: { status?: boolean };
  try {
    const result = await callAuthEndpoint<{ status?: boolean }>(
      auth.api.verifyPassword({
        body: { password: input.password },
        headers: toAuthHeaders(request, clientIp),
        asResponse: true,
      }),
    );
    verified = result.data ?? {};
  } catch (error) {
    if (error instanceof AuthEndpointError) {
      throw new AppError(
        "UNAUTHORIZED",
        CATALOG_MESSAGES.invalidPassword,
        undefined,
        CATALOG_REASONS.invalidPassword,
      );
    }
    throw error;
  }

  if (verified.status !== true) {
    throw new AppError(
      "UNAUTHORIZED",
      CATALOG_MESSAGES.invalidPassword,
      undefined,
      CATALOG_REASONS.invalidPassword,
    );
  }

  await hardDeleteStore(env, db, context.store, {
    type: "owner",
    id: context.actor.id,
    metadata: { source: "panel" },
  });
}

/** Tienda completa por id (el console la necesita sin dueño embebido). */
export async function findStoreRow(db: Database, storeId: string): Promise<Store | null> {
  return getStoreById(db, storeId);
}
