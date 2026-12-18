/**
 * Fixtures de los tests de catálogo/panel/console.
 *
 * Todo corre contra D1 y R2 locales (sin red). Cada fichero de test tiene su
 * propio almacenamiento aislado, así que las fixtures crean sus tiendas.
 */
import type { StoreInvitationRole, StoreRole } from "@tucatalogo/types";
import { hashPassword } from "better-auth/crypto";

import { findLastEmailTo } from "../src/libs/email";
import { testEnv } from "./env";
import {
  api,
  cookiePair,
  extractOtp,
  postJson,
  uniqueEmail,
  uniqueSlug,
} from "./helpers";

export const STORE_PASSWORD = "Contraseña123";
export const ADMIN_PASSWORD = "AdminContraseña1";

export interface StoreFixture {
  slug: string;
  storeId: string;
  userId: string;
  email: string;
  password: string;
  cookie: string;
}

export interface StoreMemberFixture extends StoreFixture {
  memberId: string;
  role: StoreRole;
}

interface CreateStoreOptions {
  email?: string;
  slug?: string;
  currency?: string;
  themeId?: string;
  whatsappNumber?: string;
}

/** Registro + login de tienda: devuelve slug, id y cookie de sesión. */
export async function createStore(options: CreateStoreOptions = {}): Promise<StoreFixture> {
  const email = options.email ?? uniqueEmail();
  const slug = options.slug ?? uniqueSlug();

  const otp = await postJson("/auth/store/signup/otp", {
    email,
    slug,
    turnstileToken: "test-token",
  });
  if (otp.status !== 202) throw new Error(`OTP falló: ${otp.status} ${await otp.text()}`);

  const message = findLastEmailTo(email);
  if (!message) throw new Error("No se envió el OTP");
  const code = extractOtp(message.text);

  const signup = await postJson("/auth/store/signup", {
    name: "Dueña Ejemplo",
    email,
    password: STORE_PASSWORD,
    storeName: "Tienda Ejemplo",
    slug,
    currency: options.currency ?? "USD",
    themeId: options.themeId ?? "rose",
    ...(options.whatsappNumber ? { whatsappNumber: options.whatsappNumber } : {}),
    code,
  });
  if (signup.status !== 201) throw new Error(`signup falló: ${signup.status} ${await signup.text()}`);

  const body = (await signup.json()) as { user: { id: string }; store: { id: string } };

  const login = await postJson(
    "/auth/store/login",
    { email, password: STORE_PASSWORD },
    { "x-store-slug": slug },
  );
  if (login.status !== 200) throw new Error(`login falló: ${login.status} ${await login.text()}`);

  return {
    slug,
    storeId: body.store.id,
    userId: body.user.id,
    email,
    password: STORE_PASSWORD,
    cookie: cookiePair(login, "store.session_token"),
  };
}

/** Inserts a store member directly in D1 and logs them in via `/auth/store/login`. */
export async function createStoreMember(
  store: StoreFixture,
  role: StoreInvitationRole,
  options: { email?: string; name?: string; password?: string } = {},
): Promise<StoreMemberFixture> {
  const email = options.email ?? uniqueEmail(role);
  const name = options.name ?? `Miembro ${role}`;
  const password = options.password ?? STORE_PASSWORD;
  const userId = crypto.randomUUID();
  const accountId = crypto.randomUUID();
  const memberId = crypto.randomUUID();
  const now = Date.now();
  const passwordHash = await hashPassword(password);

  await testEnv.DB.batch([
    testEnv.DB.prepare(
      "INSERT INTO store_users (id, store_id, email, email_verified, name, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?, ?)",
    ).bind(userId, store.storeId, email, name, now, now),
    testEnv.DB.prepare(
      "INSERT INTO store_accounts (id, account_id, provider_id, user_id, password, created_at, updated_at) VALUES (?, ?, 'credential', ?, ?, ?, ?)",
    ).bind(accountId, userId, userId, passwordHash, now, now),
    testEnv.DB.prepare(
      "INSERT INTO store_members (id, store_id, user_id, role, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
    ).bind(memberId, store.storeId, userId, role, now, now),
  ]);

  const login = await postJson(
    "/auth/store/login",
    { email, password },
    { "x-store-slug": store.slug },
  );
  if (login.status !== 200) {
    throw new Error(`member login failed: ${login.status} ${await login.text()}`);
  }

  return {
    slug: store.slug,
    storeId: store.storeId,
    userId,
    memberId,
    role,
    email,
    password,
    cookie: cookiePair(login, "store.session_token"),
  };
}

export interface AdminFixture {
  email: string;
  password: string;
  cookie: string;
  adminId: string;
}

/**
 * Limpia el reino console (`/init` es one-time por base). Cada fichero de test
 * tiene su propio D1 aislado; esto solo ordena los casos dentro del fichero.
 */
export async function resetAdminRealm(): Promise<void> {
  await testEnv.DB.batch([
    testEnv.DB.prepare("DELETE FROM admin_two_factor"),
    testEnv.DB.prepare("DELETE FROM admin_sessions"),
    testEnv.DB.prepare("DELETE FROM admin_accounts"),
    testEnv.DB.prepare("DELETE FROM admin_verifications"),
    testEnv.DB.prepare("DELETE FROM admin_users"),
    testEnv.DB.prepare("DELETE FROM audit_log"),
  ]);
}

/** `/init`: creates the admin with optional 2FA disabled and returns the session cookie. */
export async function createAdminSession(): Promise<AdminFixture> {
  const email = uniqueEmail("admin");
  const init = await postJson("/auth/console/init", {
    name: "Admin",
    email,
    password: ADMIN_PASSWORD,
  });
  if (init.status !== 201) throw new Error(`init falló: ${init.status} ${await init.text()}`);

  const body = (await init.json()) as {
    admin: { id: string };
  };

  return {
    email,
    password: ADMIN_PASSWORD,
    cookie: cookiePair(init, "console.session_token"),
    adminId: body.admin.id,
  };
}

/** Petición JSON al panel con la sesión y el slug de la tienda. */
export function panelRequest(
  fixture: StoreFixture,
  method: string,
  path: string,
  body?: unknown,
): Promise<Response> {
  const headers: Record<string, string> = {
    cookie: fixture.cookie,
    "x-store-slug": fixture.slug,
  };
  if (body !== undefined) headers["content-type"] = "application/json";

  return api(path, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

/** POST multipart al panel (imágenes). */
export function panelMultipart(
  fixture: StoreFixture,
  path: string,
  form: FormData,
): Promise<Response> {
  return api(path, {
    method: "POST",
    headers: { cookie: fixture.cookie, "x-store-slug": fixture.slug },
    body: form,
  });
}

/** Petición JSON al console con la cookie de admin. */
export function consoleRequest(
  admin: AdminFixture,
  method: string,
  path: string,
  body?: unknown,
): Promise<Response> {
  const headers: Record<string, string> = { cookie: admin.cookie };
  if (body !== undefined) headers["content-type"] = "application/json";

  return api(path, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

export async function readJson<T>(response: Response): Promise<T> {
  return (await response.json()) as T;
}
