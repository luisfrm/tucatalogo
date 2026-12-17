import type { StoreRole } from "@tucatalogo/types";

import type { Env } from "./env";
import type { StoreRow } from "./repositories/auth-store";

export type AppEnv = {
  Bindings: Env;
  Variables: {
    requestId: string;
    /** Context resolved by `requireStoreSession` (never from request body). */
    store?: StoreRow;
    storeId?: string;
    storeSlug?: string;
    storeUser?: { id: string; email: string; name: string };
    storeRole?: StoreRole;
    /** Context resolved by `requireAdminSession`. */
    adminId?: string;
    adminUser?: { id: string; email: string; name: string; twoFactorEnabled: boolean };
  };
};

/** Versión del esqueleto; el deploy real la fija en F7. */
export const APP_VERSION = "0.0.0-f1";
