/**
 * Typed accessors for context values populated by `requireStoreSession`.
 *
 * `storeId` always comes from the session and server-resolved store slug
 * (PLAN §7.8 / P4). No handler accepts it from body or query.
 */
import type { Context } from "hono";

import type { Store } from "@tucatalogo/db";
import type { StoreRole } from "@tucatalogo/types";

import { AppError } from "../errors";
import type { AppEnv } from "../types";

export interface StoreSessionUser {
  id: string;
  email: string;
  name: string;
}

export function sessionStore(c: Context<AppEnv>): Store {
  const store = c.get("store") as Store | undefined;
  if (!store) {
    throw new AppError("INTERNAL", "Contexto de tienda ausente.");
  }
  return store;
}

export function sessionUser(c: Context<AppEnv>): StoreSessionUser {
  const user = c.get("storeUser");
  if (!user) {
    throw new AppError("INTERNAL", "Contexto de usuario ausente.");
  }
  return user;
}

export function sessionRole(c: Context<AppEnv>): StoreRole {
  const role = c.get("storeRole");
  if (!role) {
    throw new AppError("INTERNAL", "Contexto de rol ausente.");
  }
  return role;
}

export function sessionStoreId(c: Context<AppEnv>): string {
  const storeId = c.get("storeId");
  if (!storeId) {
    throw new AppError("INTERNAL", "Contexto de tienda ausente.");
  }
  return storeId;
}
