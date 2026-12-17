import type { StoreRole } from "@tucatalogo/types";

export const PERMISSION_MODULES = [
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
] as const;

export type PermissionModule = (typeof PERMISSION_MODULES)[number];

export const PERMISSION_ACTIONS = ["read", "write"] as const;

export type PermissionAction = (typeof PERMISSION_ACTIONS)[number];

type ModulePermissions = Readonly<Record<PermissionAction, boolean>>;

export type RolePermissionMatrix = Readonly<
  Record<StoreRole, Readonly<Record<PermissionModule, ModulePermissions>>>
>;

const READ_WRITE: ModulePermissions = Object.freeze({ read: true, write: true });
const READ_ONLY: ModulePermissions = Object.freeze({ read: true, write: false });
const NONE: ModulePermissions = Object.freeze({ read: false, write: false });

/** Single source of truth for store role permissions shared by API and UI (E03). */
export const ROLE_PERMISSIONS: RolePermissionMatrix = Object.freeze({
  owner: Object.freeze({
    dashboard: READ_WRITE,
    products: READ_WRITE,
    categories: READ_WRITE,
    hero: READ_WRITE,
    links: READ_WRITE,
    settings: READ_WRITE,
    logo: READ_WRITE,
    store_status: READ_WRITE,
    store_delete: READ_WRITE,
    members: READ_WRITE,
  }),
  editor: Object.freeze({
    dashboard: READ_ONLY,
    products: READ_WRITE,
    categories: READ_WRITE,
    hero: READ_WRITE,
    links: READ_WRITE,
    settings: READ_WRITE,
    logo: READ_WRITE,
    store_status: NONE,
    store_delete: NONE,
    members: NONE,
  }),
  reader: Object.freeze({
    dashboard: READ_ONLY,
    products: READ_ONLY,
    categories: READ_ONLY,
    hero: READ_ONLY,
    links: READ_ONLY,
    settings: NONE,
    logo: NONE,
    store_status: NONE,
    store_delete: NONE,
    members: NONE,
  }),
});

/** Checks whether a store role can perform an action on a module. Fails closed on unknown inputs. */
export function can(
  role: StoreRole,
  module: PermissionModule,
  action: PermissionAction,
): boolean {
  if (!Object.prototype.hasOwnProperty.call(ROLE_PERMISSIONS, role)) return false;
  const rolePermissions = ROLE_PERMISSIONS[role];
  if (!Object.prototype.hasOwnProperty.call(rolePermissions, module)) return false;
  const modulePermissions = rolePermissions[module];
  if (!Object.prototype.hasOwnProperty.call(modulePermissions, action)) return false;
  return modulePermissions[action] === true;
}

export function canRead(role: StoreRole, module: PermissionModule): boolean {
  return can(role, module, "read");
}

export function canWrite(role: StoreRole, module: PermissionModule): boolean {
  return can(role, module, "write");
}

/** Returns the list of modules the role can access for the given action (default: read). */
export function allowedModules(
  role: StoreRole,
  action: PermissionAction = "read",
): PermissionModule[] {
  return PERMISSION_MODULES.filter((module) => can(role, module, action));
}
