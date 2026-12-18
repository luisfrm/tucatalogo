/**
 * Instancias de Better Auth por reino, cacheadas por isolate.
 *
 * `wrangler` reutiliza el isolate entre peticiones; reconstruir la instancia en
 * cada request es correcto pero innecesario. El reino tienda está acotado al
 * `storeId` resuelto en servidor (E05, #129), con caché acotado para evitar
 * crecimiento sin límite en isolates multi-tienda.
 */
import { createConsoleAuth, type ConsoleAuth } from "./console";
import {
  createStoreAuth,
  createStoreLogoutAuth,
  type StoreAuth,
  type StoreAuthScope,
  type StoreLogoutAuth,
} from "./store";
import type { Env } from "../env";

const MAX_STORE_AUTH_CACHE_SIZE = 64;

const storeAuthCache = new Map<string, StoreAuth>();
const storeLogoutAuthCache = new Map<string, StoreLogoutAuth>();
const consoleAuthCache = new Map<string, ConsoleAuth>();

export function getStoreAuth(env: Env, store: StoreAuthScope): StoreAuth {
  const key = [
    env.ENVIRONMENT,
    env.BETTER_AUTH_SECRET_STORE ?? "",
    env.EMAIL_DRIVER ?? "",
    env.STORE_ORIGIN_TEMPLATE ?? "",
    store.id,
    store.slug,
    store.ownerId,
  ].join("|");

  const cached = storeAuthCache.get(key);
  if (cached) return cached;

  if (storeAuthCache.size >= MAX_STORE_AUTH_CACHE_SIZE) {
    const oldestKey = storeAuthCache.keys().next().value;
    if (oldestKey !== undefined) {
      storeAuthCache.delete(oldestKey);
    }
  }

  const auth = createStoreAuth(env, store);
  storeAuthCache.set(key, auth);
  return auth;
}

export function getStoreLogoutAuth(env: Env): StoreLogoutAuth {
  const key = `${env.ENVIRONMENT}|${env.BETTER_AUTH_SECRET_STORE ?? ""}`;
  const cached = storeLogoutAuthCache.get(key);
  if (cached) return cached;
  const auth = createStoreLogoutAuth(env);
  storeLogoutAuthCache.set(key, auth);
  return auth;
}

export function getConsoleAuth(env: Env): ConsoleAuth {
  const key = `${env.ENVIRONMENT}|${env.BETTER_AUTH_SECRET_CONSOLE ?? ""}`;
  const cached = consoleAuthCache.get(key);
  if (cached) return cached;
  const auth = createConsoleAuth(env);
  consoleAuthCache.set(key, auth);
  return auth;
}
