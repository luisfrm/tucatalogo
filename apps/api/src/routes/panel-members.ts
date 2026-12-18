/**
 * Store members and invitations routes (`/panel/members/*`, E03, issue #85).
 *
 * Owner-only via `requirePermission("members", "read" | "write")` after
 * `requireStoreSession` resolves the store and fresh membership.
 */
import { Hono } from "hono";
import type { Context } from "hono";

import {
  memberInviteCreateSchema,
  memberInviteResendSchema,
  memberInviteRevokeSchema,
  memberRemoveResponseSchema,
  memberRemoveSchema,
  memberRoleUpdateSchema,
  panelInvitationSchema,
  panelMemberListSchema,
  panelMemberSchema,
} from "@tucatalogo/types";

import { parseJsonBody, parseSchema } from "../libs/validate";
import { dbFor, requirePermission } from "../middleware/session";
import { sessionStore, sessionUser } from "../middleware/store-context";
import {
  inviteStoreMember,
  listPanelMembers,
  removeStoreMember,
  resendStoreInvitation,
  revokeStoreInvitation,
  updateStoreMemberRoleService,
} from "../services/members";
import type { AppEnv } from "../types";

function context(c: Context<AppEnv>) {
  return {
    store: sessionStore(c),
    actor: sessionUser(c),
    requestId: c.get("requestId"),
  };
}

export const panelMembersRoutes = new Hono<AppEnv>()
  /** GET /panel/members — owner lists members and pending invitations. */
  .get("/", requirePermission("members", "read"), async (c) => {
    const list = await listPanelMembers(dbFor(c), context(c));
    return c.json(panelMemberListSchema.parse(list));
  })
  /** POST /panel/members/invite — owner invites an editor or reader by email. */
  .post("/invite", requirePermission("members", "write"), async (c) => {
    const input = await parseJsonBody(c, memberInviteCreateSchema);
    const invitation = await inviteStoreMember(c.env, dbFor(c), context(c), input);
    return c.json(panelInvitationSchema.parse(invitation), 201);
  })
  /** POST /panel/members/invitations/:id/resend — rotates token and extends TTL by 48h. */
  .post("/invitations/:id/resend", requirePermission("members", "write"), async (c) => {
    const { invitationId } = parseSchema(
      { invitationId: c.req.param("id") },
      memberInviteResendSchema,
    );
    const invitation = await resendStoreInvitation(c.env, dbFor(c), context(c), invitationId);
    return c.json(panelInvitationSchema.parse(invitation), 201);
  })
  /** DELETE /panel/members/invitations/:id — revokes a pending invitation. */
  .delete("/invitations/:id", requirePermission("members", "write"), async (c) => {
    const { invitationId } = parseSchema(
      { invitationId: c.req.param("id") },
      memberInviteRevokeSchema,
    );
    await revokeStoreInvitation(dbFor(c), context(c), invitationId);
    return c.body(null, 204);
  })
  /** PATCH /panel/members/:id — toggles a non-owner member role between editor and reader. */
  .patch("/:id", requirePermission("members", "write"), async (c) => {
    const { memberId } = parseSchema({ memberId: c.req.param("id") }, memberRemoveSchema);
    const input = await parseJsonBody(c, memberRoleUpdateSchema);
    const updated = await updateStoreMemberRoleService(dbFor(c), context(c), memberId, input);
    return c.json(panelMemberSchema.parse(updated));
  })
  /** DELETE /panel/members/:id — atomically expels a non-owner member and deletes their user account. */
  .delete("/:id", requirePermission("members", "write"), async (c) => {
    const { memberId } = parseSchema({ memberId: c.req.param("id") }, memberRemoveSchema);
    const result = await removeStoreMember(dbFor(c), context(c), memberId);
    return c.json(memberRemoveResponseSchema.parse(result));
  });
