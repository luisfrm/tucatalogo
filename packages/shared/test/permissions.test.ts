import { describe, expect, it } from "vitest";

import { STORE_ROLES, type StoreRole } from "@tucatalogo/types";

import {
  PERMISSION_ACTIONS,
  PERMISSION_MODULES,
  ROLE_PERMISSIONS,
  allowedModules,
  can,
  canRead,
  canWrite,
  type PermissionAction,
  type PermissionModule,
} from "../src/index";

const EXPECTED_MODULES: readonly PermissionModule[] = [
  "dashboard",
  "products",
  "categories",
  "hero",
  "links",
  "settings",
  "logo",
  "store_status",
  "store_delete",
  "members",
];

const EXPECTED_MATRIX: Record<StoreRole, Record<PermissionModule, Record<PermissionAction, boolean>>> = {
  owner: {
    dashboard: { read: true, write: true },
    products: { read: true, write: true },
    categories: { read: true, write: true },
    hero: { read: true, write: true },
    links: { read: true, write: true },
    settings: { read: true, write: true },
    logo: { read: true, write: true },
    store_status: { read: true, write: true },
    store_delete: { read: true, write: true },
    members: { read: true, write: true },
  },
  editor: {
    dashboard: { read: true, write: false },
    products: { read: true, write: true },
    categories: { read: true, write: true },
    hero: { read: true, write: true },
    links: { read: true, write: true },
    settings: { read: true, write: true },
    logo: { read: true, write: true },
    store_status: { read: false, write: false },
    store_delete: { read: false, write: false },
    members: { read: false, write: false },
  },
  reader: {
    dashboard: { read: true, write: false },
    products: { read: true, write: false },
    categories: { read: true, write: false },
    hero: { read: true, write: false },
    links: { read: true, write: false },
    settings: { read: false, write: false },
    logo: { read: false, write: false },
    store_status: { read: false, write: false },
    store_delete: { read: false, write: false },
    members: { read: false, write: false },
  },
};

describe("store role permission matrix", () => {
  it("declares the exact 10 modules and 2 actions", () => {
    expect(PERMISSION_MODULES).toEqual(EXPECTED_MODULES);
    expect(PERMISSION_ACTIONS).toEqual(["read", "write"]);
    expect(Object.keys(ROLE_PERMISSIONS).sort()).toEqual([...STORE_ROLES].sort());
  });

  it("matches every cell across 3 roles x 10 modules x 2 actions (60 cells)", () => {
    let checkedCells = 0;
    for (const role of STORE_ROLES) {
      for (const module of PERMISSION_MODULES) {
        for (const action of PERMISSION_ACTIONS) {
          expect(can(role, module, action), `${role}:${module}:${action}`).toBe(
            EXPECTED_MATRIX[role][module][action],
          );
          checkedCells += 1;
        }
      }
    }
    expect(checkedCells).toBe(60);
  });

  it("enforces all required negative and positive permission cases", () => {
    expect(can("reader", "settings", "read")).toBe(false);
    expect(can("reader", "members", "read")).toBe(false);
    expect(can("editor", "members", "read")).toBe(false);
    expect(can("editor", "store_status", "write")).toBe(false);
    expect(can("editor", "store_delete", "write")).toBe(false);
    expect(can("owner", "members", "write")).toBe(true);

    for (const module of PERMISSION_MODULES) {
      expect(can("reader", module, "write"), `reader:write:${module}`).toBe(false);
    }
  });

  it("fails closed on unknown roles, modules, or actions", () => {
    expect(can("admin" as StoreRole, "products", "read")).toBe(false);
    expect(can("__proto__" as StoreRole, "products", "read")).toBe(false);
    expect(can("owner", "unknown" as PermissionModule, "read")).toBe(false);
    expect(can("owner", "products", "delete" as PermissionAction)).toBe(false);
  });

  it("canRead, canWrite, and allowedModules match can()", () => {
    for (const role of STORE_ROLES) {
      for (const module of PERMISSION_MODULES) {
        expect(canRead(role, module)).toBe(can(role, module, "read"));
        expect(canWrite(role, module)).toBe(can(role, module, "write"));
      }
      expect(allowedModules(role)).toEqual(
        PERMISSION_MODULES.filter((module) => can(role, module, "read")),
      );
      expect(allowedModules(role, "write")).toEqual(
        PERMISSION_MODULES.filter((module) => can(role, module, "write")),
      );
    }
  });
});
