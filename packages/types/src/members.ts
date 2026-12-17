import { z } from "zod";

import { authUserSchema, emailSchema, passwordSchema, storeSummarySchema } from "./auth";
import {
  storeInvitationRoleSchema,
  storeInvitationStatusSchema,
  storeRoleSchema,
} from "./store";

/**
 * Store member and invitation contracts (E03, issue #83).
 *
 * No input schema accepts `storeId` because the store is always resolved
 * server-side from the host/session.
 */

const memberResourceIdSchema = z
  .string()
  .trim()
  .min(1, "Falta el identificador")
  .max(64, "El identificador no es válido");

/** Stable `error.reason` codes for store members, invitations, and role authorization (E03). */
export const MEMBER_ERROR_REASONS = {
  invitationInvalid: "INVITATION_INVALID",
  invitationExpired: "INVITATION_EXPIRED",
  invitationAlreadyUsed: "INVITATION_ALREADY_USED",
  invitationRevoked: "INVITATION_REVOKED",
  invitationNotFound: "INVITATION_NOT_FOUND",
  invitationPending: "INVITATION_PENDING",
  emailBelongsToOtherStore: "EMAIL_BELONGS_TO_OTHER_STORE",
  alreadyStoreMember: "ALREADY_STORE_MEMBER",
  roleForbidden: "ROLE_FORBIDDEN",
  memberNotFound: "MEMBER_NOT_FOUND",
  ownerRoleImmutable: "OWNER_ROLE_IMMUTABLE",
} as const;
export type MemberErrorReason =
  (typeof MEMBER_ERROR_REASONS)[keyof typeof MEMBER_ERROR_REASONS];

export const invitationTokenSchema = z
  .string()
  .trim()
  .min(1, "El enlace de invitación no es válido")
  .max(256, "El enlace de invitación no es válido");

export const memberNameSchema = z
  .string()
  .trim()
  .min(2, "Escribe tu nombre")
  .max(80, "El nombre es demasiado largo");

export const panelMemberSchema = z.object({
  id: z.string(),
  userId: z.string(),
  name: z.string(),
  email: z.string(),
  role: storeRoleSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type PanelMember = z.infer<typeof panelMemberSchema>;

/** Publicly safe invitation view; never exposes `tokenHash`. */
export const panelInvitationSchema = z.object({
  id: z.string(),
  email: z.string(),
  role: storeInvitationRoleSchema,
  status: storeInvitationStatusSchema,
  expiresAt: z.string(),
  invitedBy: z.string(),
  createdAt: z.string(),
  acceptedAt: z.string().nullable(),
});
export type PanelInvitation = z.infer<typeof panelInvitationSchema>;

export const panelMemberListSchema = z.object({
  members: z.array(panelMemberSchema),
  invitations: z.array(panelInvitationSchema),
});
export type PanelMemberList = z.infer<typeof panelMemberListSchema>;

export const memberInviteCreateSchema = z.strictObject({
  email: emailSchema,
  role: storeInvitationRoleSchema,
});
export type MemberInviteCreateInput = z.infer<typeof memberInviteCreateSchema>;

export const memberInviteResendSchema = z.strictObject({
  invitationId: memberResourceIdSchema,
});
export type MemberInviteResendInput = z.infer<typeof memberInviteResendSchema>;

export const memberInviteRevokeSchema = z.strictObject({
  invitationId: memberResourceIdSchema,
});
export type MemberInviteRevokeInput = z.infer<typeof memberInviteRevokeSchema>;

export const memberInvitePreviewSchema = z.object({
  email: z.string(),
  role: storeInvitationRoleSchema,
  expiresAt: z.string(),
  store: storeSummarySchema,
});
export type MemberInvitePreview = z.infer<typeof memberInvitePreviewSchema>;

export const memberInviteAcceptSchema = z.strictObject({
  token: invitationTokenSchema,
  name: memberNameSchema,
  password: passwordSchema,
});
export type MemberInviteAcceptInput = z.infer<typeof memberInviteAcceptSchema>;

export const memberInviteAcceptResponseSchema = z.object({
  user: authUserSchema,
  store: storeSummarySchema,
  role: storeInvitationRoleSchema,
  expiresAt: z.string(),
});
export type MemberInviteAcceptResponse = z.infer<typeof memberInviteAcceptResponseSchema>;

export const memberRoleUpdateSchema = z.strictObject({
  role: storeInvitationRoleSchema,
});
export type MemberRoleUpdateInput = z.infer<typeof memberRoleUpdateSchema>;

export const memberRemoveSchema = z.strictObject({
  memberId: memberResourceIdSchema,
});
export type MemberRemoveInput = z.infer<typeof memberRemoveSchema>;

export const memberRemoveResponseSchema = z.object({
  ok: z.literal(true),
  removedMemberId: z.string(),
});
export type MemberRemoveResponse = z.infer<typeof memberRemoveResponseSchema>;
