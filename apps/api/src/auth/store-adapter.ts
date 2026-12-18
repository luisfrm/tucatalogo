/**
 * Store-scoped Better Auth database adapter (E05, issue #129).
 *
 * Wraps `drizzleAdapter` so every operation of a store-realm Better Auth
 * instance is strictly scoped to a single server-resolved `storeId`:
 * - `user` (`store_users`): always enforces `storeId = <storeId>` on reads,
 *   writes, updates, deletes, and counts; never allows mutating `storeId`.
 * - `verification` (`store_verifications`): namespaces `identifier` under
 *   `store:<storeId>:` on writes and queries, and strips the prefix on return,
 *   so reset tokens and email verifications never leak, collide, or get
 *   consumed across stores sharing the same email.
 */
import type { BetterAuthOptions } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";

import type { Database } from "@tucatalogo/db";
import {
  storeAccounts,
  storeSessions,
  storeUsers,
  storeVerifications,
} from "@tucatalogo/db/schema";

import {
  scopeStoreVerificationIdentifier,
  storeVerificationPrefix,
  unscopeStoreVerificationIdentifier,
} from "../libs/verifications";

type DrizzleAdapterFactory = ReturnType<typeof drizzleAdapter>;
type BetterAuthDbAdapter = ReturnType<DrizzleAdapterFactory>;
type AdapterWhere = Parameters<BetterAuthDbAdapter["findOne"]>[0]["where"][number];

function scopeUserWhere(where: AdapterWhere[] | undefined, storeId: string): AdapterWhere[] {
  const withoutStore = (where ?? []).filter((clause) => clause.field !== "storeId");
  return [
    ...withoutStore,
    { field: "storeId", value: storeId, operator: "eq", connector: "AND" },
  ];
}

function scopeVerificationWhere(
  where: AdapterWhere[] | undefined,
  storeId: string,
): AdapterWhere[] {
  const prefix = storeVerificationPrefix(storeId);
  let hasExactAndIdentifier = false;

  const rewritten = (where ?? []).map((clause): AdapterWhere => {
    if (clause.field !== "identifier") return clause;

    const op = clause.operator ?? "eq";
    const isAnd = clause.connector === undefined || clause.connector === "AND";

    if (typeof clause.value === "string") {
      if (op === "eq" || op === "ne" || op === "starts_with") {
        if (isAnd && (op === "eq" || op === "starts_with")) {
          hasExactAndIdentifier = true;
        }
        return {
          ...clause,
          value: scopeStoreVerificationIdentifier(storeId, clause.value),
        };
      }
    }

    if (
      Array.isArray(clause.value) &&
      (op === "in" || op === "not_in") &&
      clause.value.every((entry): entry is string => typeof entry === "string")
    ) {
      if (isAnd && op === "in") {
        hasExactAndIdentifier = true;
      }
      return {
        ...clause,
        value: clause.value.map((entry) => scopeStoreVerificationIdentifier(storeId, entry)),
      };
    }

    return clause;
  });

  if (hasExactAndIdentifier) return rewritten;

  return [
    ...rewritten,
    { field: "identifier", value: prefix, operator: "starts_with", connector: "AND" },
  ];
}

function scopeWhereForModel(
  model: string,
  where: AdapterWhere[] | undefined,
  storeId: string,
): AdapterWhere[] | undefined {
  if (model === "user") return scopeUserWhere(where, storeId);
  if (model === "verification") return scopeVerificationWhere(where, storeId);
  return where;
}

function unscopeVerificationRecord<T>(model: string, value: T, storeId: string): T {
  if (model !== "verification" || !value || typeof value !== "object") return value;
  const record = value as Record<string, unknown>;
  if (typeof record.identifier !== "string") return value;
  return {
    ...record,
    identifier: unscopeStoreVerificationIdentifier(storeId, record.identifier),
  } as T;
}

function scopeWriteData<T extends Record<string, unknown>>(
  model: string,
  data: T,
  storeId: string,
  action: "create" | "update",
): T {
  if (model === "user") {
    if (action === "create" || "storeId" in data) {
      return { ...data, storeId };
    }
    return data;
  }

  if (model === "verification" && typeof data.identifier === "string") {
    return {
      ...data,
      identifier: scopeStoreVerificationIdentifier(storeId, data.identifier),
    };
  }

  return data;
}

function wrapAdapterMethods<T extends Omit<BetterAuthDbAdapter, "transaction">>(
  base: T,
  storeId: string,
): T {
  return {
    ...base,
    create: async (args) => {
      const scopedData = scopeWriteData(args.model, args.data, storeId, "create");
      const created = await base.create({ ...args, data: scopedData });
      return unscopeVerificationRecord(args.model, created, storeId);
    },
    findOne: async (args) => {
      const scopedWhere = scopeWhereForModel(args.model, args.where, storeId) ?? args.where;
      const found = await base.findOne({ ...args, where: scopedWhere });
      return unscopeVerificationRecord(args.model, found, storeId);
    },
    findMany: async (args) => {
      const scopedWhere = scopeWhereForModel(args.model, args.where, storeId);
      const rows = await base.findMany({ ...args, where: scopedWhere });
      if (args.model !== "verification") return rows;
      return rows.map((row) => unscopeVerificationRecord(args.model, row, storeId));
    },
    count: async (args) => {
      const scopedWhere = scopeWhereForModel(args.model, args.where, storeId);
      return base.count({ ...args, where: scopedWhere });
    },
    update: async (args) => {
      const scopedWhere = scopeWhereForModel(args.model, args.where, storeId) ?? args.where;
      const scopedUpdate = scopeWriteData(args.model, args.update, storeId, "update");
      const updated = await base.update({
        ...args,
        where: scopedWhere,
        update: scopedUpdate,
      });
      return unscopeVerificationRecord(args.model, updated, storeId);
    },
    updateMany: async (args) => {
      const scopedWhere = scopeWhereForModel(args.model, args.where, storeId) ?? args.where;
      const scopedUpdate = scopeWriteData(args.model, args.update, storeId, "update");
      return base.updateMany({
        ...args,
        where: scopedWhere,
        update: scopedUpdate,
      });
    },
    delete: async (args) => {
      const scopedWhere = scopeWhereForModel(args.model, args.where, storeId) ?? args.where;
      return base.delete({ ...args, where: scopedWhere });
    },
    deleteMany: async (args) => {
      const scopedWhere = scopeWhereForModel(args.model, args.where, storeId) ?? args.where;
      return base.deleteMany({ ...args, where: scopedWhere });
    },
    consumeOne: async (args) => {
      const scopedWhere = scopeWhereForModel(args.model, args.where, storeId) ?? args.where;
      const consumed = await base.consumeOne({ ...args, where: scopedWhere });
      return unscopeVerificationRecord(args.model, consumed, storeId);
    },
    incrementOne: async (args) => {
      const scopedWhere = scopeWhereForModel(args.model, args.where, storeId) ?? args.where;
      const scopedSet = args.set
        ? scopeWriteData(args.model, args.set, storeId, "update")
        : args.set;
      const updated = await base.incrementOne({
        ...args,
        where: scopedWhere,
        set: scopedSet,
      });
      return unscopeVerificationRecord(args.model, updated, storeId);
    },
  };
}

export function createStoreScopedAdapter(db: Database, storeId: string) {
  const baseFactory = drizzleAdapter(db, {
    provider: "sqlite",
    transaction: false,
    schema: {
      user: storeUsers,
      session: storeSessions,
      account: storeAccounts,
      verification: storeVerifications,
    },
  });

  return (options: BetterAuthOptions): BetterAuthDbAdapter => {
    const base = baseFactory(options);
    const wrapped = wrapAdapterMethods(base, storeId);
    return {
      ...wrapped,
      transaction: (callback) =>
        base.transaction((trx) => callback(wrapAdapterMethods(trx, storeId))),
    };
  };
}
