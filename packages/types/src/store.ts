import { z } from "zod";

/** Monedas admitidas en el MVP (PLAN §6.5). */
export const CURRENCIES = ["USD", "EUR", "COP", "VES", "ARS"] as const;

export const currencySchema = z.enum(CURRENCIES);

export type Currency = z.infer<typeof currencySchema>;

/** Estados de tienda. No existe `isActive` (D3). */
export const STORE_STATUSES = ["pending", "active", "suspended"] as const;
export const storeStatusSchema = z.enum(STORE_STATUSES);
export type StoreStatus = z.infer<typeof storeStatusSchema>;

export const SUSPENDED_BY = ["owner", "admin"] as const;
export const suspendedBySchema = z.enum(SUSPENDED_BY);
export type SuspendedBy = z.infer<typeof suspendedBySchema>;

/** El MVP solo admite claro como modo por defecto (PLAN §6.5 / §10.7). */
export const COLOR_MODES = ["light", "dark"] as const;
export const colorModeSchema = z.enum(COLOR_MODES);
export type ColorMode = z.infer<typeof colorModeSchema>;

/** Store member roles (E03, issues #82/#83). Must match `store_members_role_ck`. */
export const STORE_ROLES = ["owner", "editor", "reader"] as const;
export const storeRoleSchema = z.enum(STORE_ROLES, "Selecciona un rol válido");
export type StoreRole = z.infer<typeof storeRoleSchema>;

/** Assignable non-owner member roles (matches `store_invitations_role_ck`). */
export const STORE_INVITATION_ROLES = ["editor", "reader"] as const;
export const storeInvitationRoleSchema = z.enum(
  STORE_INVITATION_ROLES,
  "El rol debe ser editor o lector",
);
export type StoreInvitationRole = z.infer<typeof storeInvitationRoleSchema>;

/** Invitation lifecycle statuses (matches `store_invitations_status_ck`). */
export const STORE_INVITATION_STATUSES = [
  "pending",
  "accepted",
  "expired",
  "revoked",
] as const;
export const storeInvitationStatusSchema = z.enum(STORE_INVITATION_STATUSES);
export type StoreInvitationStatus = z.infer<typeof storeInvitationStatusSchema>;
