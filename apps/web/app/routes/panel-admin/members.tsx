import { listPanelMembers, sendMutation } from "@tucatalogo/api-client";
import { canWrite } from "@tucatalogo/shared";
import {
  memberInviteCreateSchema,
  memberInviteResendSchema,
  memberInviteRevokeSchema,
  memberRemoveResponseSchema,
  memberRemoveSchema,
  memberRoleUpdateSchema,
  panelInvitationSchema,
  panelMemberSchema,
} from "@tucatalogo/types";
import { Button, Input, Select } from "@tucatalogo/ui";
import { useEffect, useRef } from "react";
import { data, useFetcher } from "react-router";

import type { Route } from "./+types/members";

import {
  ConfirmDeleteDialog,
  Field,
  PanelCard,
  PanelEmpty,
  PanelPageHeader,
  StatusBadge,
} from "~/components/panel/panel-ui";
import {
  formatInvitationExpiry,
  storeRoleLabel,
  type PanelActionData,
} from "~/lib/panel";
import { useMutationFeedback } from "~/lib/panel-feedback";
import { isCreateSuccess } from "~/lib/panel-form-reset";
import {
  handlePanelLoaderError,
  panelActionFailure,
  panelMutationFailure,
  panelMutationRuntime,
  requirePanelContext,
  requirePanelPermission,
} from "~/lib/panel.server";

function errorsFromZod(error: { issues: { path: PropertyKey[]; message: string }[] }) {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.map(String).join(".") || "email";
    if (!fieldErrors[key]) fieldErrors[key] = issue.message;
  }
  return fieldErrors;
}

export async function loader({ request }: Route.LoaderArgs) {
  const context = await requirePanelContext(request);
  requirePanelPermission(context, "members", "read");

  try {
    const list = await listPanelMembers(context.runtime.api, {
      storeSlug: context.slug,
      cookie: context.cookie,
      clientIp: request.headers.get("cf-connecting-ip") ?? undefined,
    });
    return {
      siteId: context.siteId,
      role: context.role,
      members: list.members,
      invitations: list.invitations,
    };
  } catch (error) {
    handlePanelLoaderError(request, context, error, "panel.members_failed");
  }
}

export function meta() {
  return [
    { title: "Miembros · Panel" },
    { name: "robots", content: "noindex, nofollow" },
  ];
}

export async function action({ request }: Route.ActionArgs) {
  const context = await requirePanelContext(request);
  const form = await request.formData();
  const intent = String(form.get("intent") ?? "");

  if (!canWrite(context.role, "members")) {
    return data(
      {
        ok: false as const,
        intent,
        code: "FORBIDDEN",
        reason: "ROLE_FORBIDDEN",
        status: 403,
        fieldErrors: {},
      },
      { status: 403 },
    );
  }

  const validationFailure = (
    actionIntent: string,
    code: string,
    fieldErrors: Record<string, string> = {},
  ): ReturnType<typeof data> =>
    data(
      { ok: false as const, intent: actionIntent, code, status: 400, fieldErrors },
      { status: 400 },
    );

  const mutationRuntime = panelMutationRuntime(context, request);

  if (intent === "invite") {
    const parsed = memberInviteCreateSchema.safeParse({
      email: String(form.get("email") ?? ""),
      role: String(form.get("role") ?? ""),
    });
    if (!parsed.success) {
      return validationFailure(intent, "VALIDATION_ERROR", errorsFromZod(parsed.error));
    }
    try {
      const result = await sendMutation(
        mutationRuntime,
        request,
        "/panel/members/invite",
        "POST",
        parsed.data,
        panelInvitationSchema,
      );
      if (!result.ok) {
        const mapped = panelMutationFailure(context, "panel.members_invite_failed", result, intent);
        return data(mapped, { status: mapped.status ?? 400 });
      }
      return data({ ok: true as const, intent, code: "member-invited" });
    } catch (error) {
      const mapped = panelActionFailure(context, "panel.members_invite_failed", error, intent);
      return data(mapped, { status: mapped.status ?? 503 });
    }
  }

  if (intent === "resend") {
    const parsed = memberInviteResendSchema.safeParse({
      invitationId: String(form.get("invitationId") ?? ""),
    });
    if (!parsed.success) return validationFailure(intent, "MISSING_ID");
    const invitationId = parsed.data.invitationId;
    try {
      const result = await sendMutation(
        mutationRuntime,
        request,
        `/panel/members/invitations/${encodeURIComponent(invitationId)}/resend`,
        "POST",
        undefined,
        panelInvitationSchema,
      );
      if (!result.ok) {
        const mapped = panelMutationFailure(context, "panel.members_resend_failed", result, intent);
        return data(mapped, { status: mapped.status ?? 400 });
      }
      return data({ ok: true as const, intent, code: "invitation-resent" });
    } catch (error) {
      const mapped = panelActionFailure(context, "panel.members_resend_failed", error, intent);
      return data(mapped, { status: mapped.status ?? 503 });
    }
  }

  if (intent === "revoke") {
    const parsed = memberInviteRevokeSchema.safeParse({
      invitationId: String(form.get("invitationId") ?? ""),
    });
    if (!parsed.success) return validationFailure(intent, "MISSING_ID");
    if (form.get("confirm") !== "eliminar") {
      return validationFailure(intent, "CONFIRM_REQUIRED");
    }
    const invitationId = parsed.data.invitationId;
    try {
      const result = await sendMutation(
        mutationRuntime,
        request,
        `/panel/members/invitations/${encodeURIComponent(invitationId)}`,
        "DELETE",
        undefined,
        () => undefined,
      );
      if (!result.ok) {
        const mapped = panelMutationFailure(context, "panel.members_revoke_failed", result, intent);
        return data(mapped, { status: mapped.status ?? 400 });
      }
      return data({ ok: true as const, intent, code: "invitation-revoked" });
    } catch (error) {
      const mapped = panelActionFailure(context, "panel.members_revoke_failed", error, intent);
      return data(mapped, { status: mapped.status ?? 503 });
    }
  }

  if (intent === "update-role") {
    const parsedId = memberRemoveSchema.safeParse({
      memberId: String(form.get("memberId") ?? ""),
    });
    if (!parsedId.success) return validationFailure(intent, "MISSING_ID");
    const parsedRole = memberRoleUpdateSchema.safeParse({
      role: String(form.get("role") ?? ""),
    });
    if (!parsedRole.success) {
      return validationFailure(intent, "VALIDATION_ERROR", errorsFromZod(parsedRole.error));
    }
    const memberId = parsedId.data.memberId;
    try {
      const result = await sendMutation(
        mutationRuntime,
        request,
        `/panel/members/${encodeURIComponent(memberId)}`,
        "PATCH",
        parsedRole.data,
        panelMemberSchema,
      );
      if (!result.ok) {
        const mapped = panelMutationFailure(context, "panel.members_role_failed", result, intent);
        return data(mapped, { status: mapped.status ?? 400 });
      }
      return data({ ok: true as const, intent, code: "member-role-updated" });
    } catch (error) {
      const mapped = panelActionFailure(context, "panel.members_role_failed", error, intent);
      return data(mapped, { status: mapped.status ?? 503 });
    }
  }

  if (intent === "remove") {
    const parsed = memberRemoveSchema.safeParse({
      memberId: String(form.get("memberId") ?? ""),
    });
    if (!parsed.success) return validationFailure(intent, "MISSING_ID");
    if (form.get("confirm") !== "eliminar") {
      return validationFailure(intent, "CONFIRM_REQUIRED");
    }
    const memberId = parsed.data.memberId;
    try {
      const result = await sendMutation(
        mutationRuntime,
        request,
        `/panel/members/${encodeURIComponent(memberId)}`,
        "DELETE",
        undefined,
        memberRemoveResponseSchema,
      );
      if (!result.ok) {
        const mapped = panelMutationFailure(context, "panel.members_remove_failed", result, intent);
        return data(mapped, { status: mapped.status ?? 400 });
      }
      return data({ ok: true as const, intent, code: "member-removed" });
    } catch (error) {
      const mapped = panelActionFailure(context, "panel.members_remove_failed", error, intent);
      return data(mapped, { status: mapped.status ?? 503 });
    }
  }

  return validationFailure(intent, "UNKNOWN_INTENT");
}

export default function PanelMembers({ loaderData }: Route.ComponentProps) {
  const fetcher = useFetcher<PanelActionData>();
  const inviteFormRef = useRef<HTMLFormElement>(null);
  const failureData = fetcher.data && !fetcher.data.ok ? fetcher.data : undefined;
  const actionFieldErrors = failureData?.fieldErrors ?? {};
  const inviteFieldErrors = failureData?.intent === "invite" ? actionFieldErrors : {};
  const fieldErrorsPainted = failureData
    ? failureData.intent === "invite" &&
      Object.keys(actionFieldErrors).every((key) => key === "email" || key === "role")
    : true;

  useMutationFeedback(fetcher.data, { fieldErrorsPainted });
  const pending = fetcher.state !== "idle";

  useEffect(() => {
    if (isCreateSuccess(fetcher.data, "invite")) {
      inviteFormRef.current?.reset();
    }
  }, [fetcher.data]);

  return (
    <div className="flex flex-col gap-5">
      <PanelPageHeader
        eyebrow="Equipo"
        title="Miembros"
        description={
          <p>
            {loaderData.members.length}{" "}
            {loaderData.members.length === 1 ? "miembro" : "miembros"} ·{" "}
            {loaderData.invitations.length}{" "}
            {loaderData.invitations.length === 1 ? "invitación pendiente" : "invitaciones pendientes"}.
            Solo el dueño puede invitar, cambiar roles o expulsar.
          </p>
        }
      />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <PanelCard>
          <h2 className="font-heading text-base font-semibold">Invitar miembro</h2>
          <p className="mt-1 text-sm text-text-muted">
            Enviaremos un enlace de un solo uso válido por 48 horas para que cree su contraseña.
          </p>
          <fetcher.Form
            ref={inviteFormRef}
            method="post"
            className="mt-3 flex flex-col gap-3"
            noValidate
          >
            <input type="hidden" name="intent" value="invite" />
            <Field
              id="member-invite-email"
              label="Correo electrónico"
              error={inviteFieldErrors.email}
              required
            >
              <Input
                id="member-invite-email"
                name="email"
                type="email"
                inputMode="email"
                autoComplete="email"
                placeholder="persona@ejemplo.com"
                required
                invalid={Boolean(inviteFieldErrors.email)}
                aria-describedby={
                  inviteFieldErrors.email ? "member-invite-email-error" : undefined
                }
              />
            </Field>
            <Field
              id="member-invite-role"
              label="Rol"
              error={inviteFieldErrors.role}
              hint="Editor gestiona catálogo y ajustes; Lector solo consulta."
              required
            >
              <Select
                id="member-invite-role"
                name="role"
                defaultValue="editor"
                items={[
                  { value: "editor", label: "Editor" },
                  { value: "reader", label: "Lector" },
                ]}
                invalid={Boolean(inviteFieldErrors.role)}
                aria-describedby={
                  inviteFieldErrors.role ? "member-invite-role-error" : "member-invite-role-hint"
                }
              />
            </Field>
            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" loading={pending}>
                Enviar invitación
              </Button>
              {pending ? (
                <p role="status" className="text-xs text-text-muted">
                  Enviando…
                </p>
              ) : null}
            </div>
          </fetcher.Form>
        </PanelCard>

        <div className="flex flex-col gap-4">
          <PanelCard>
            <h2 className="font-heading text-base font-semibold">Equipo actual</h2>
            <ul className="mt-3 flex flex-col divide-y divide-border">
              {loaderData.members.map((member) => {
                const isOwner = member.role === "owner";
                const nextRole = member.role === "editor" ? "reader" : "editor";
                return (
                  <li
                    key={member.id}
                    className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate font-medium">{member.name}</p>
                        <StatusBadge tone={isOwner ? "success" : "neutral"}>
                          {storeRoleLabel(member.role)}
                        </StatusBadge>
                      </div>
                      <p className="truncate text-xs text-text-muted">{member.email}</p>
                    </div>
                    {!isOwner ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <fetcher.Form method="post">
                          <input type="hidden" name="intent" value="update-role" />
                          <input type="hidden" name="memberId" value={member.id} />
                          <input type="hidden" name="role" value={nextRole} />
                          <Button
                            type="submit"
                            variant="secondary"
                            size="sm"
                            className="min-h-10"
                            loading={pending}
                          >
                            {nextRole === "reader" ? "Cambiar a lector" : "Cambiar a editor"}
                          </Button>
                        </fetcher.Form>
                        <ConfirmDeleteDialog
                          triggerLabel="Expulsar"
                          triggerClassName="min-h-10"
                          title={`Expulsar a “${member.name}”`}
                          description={`Se revocará su acceso al panel de esta tienda (${member.email}).`}
                          confirmLabel="Expulsar miembro"
                          intent="remove"
                          fields={{ memberId: member.id }}
                          disabled={pending}
                          loading={pending}
                          fetcher={fetcher}
                        />
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </PanelCard>

          <PanelCard>
            <h2 className="font-heading text-base font-semibold">Invitaciones pendientes</h2>
            {loaderData.invitations.length === 0 ? (
              <div className="mt-3">
                <PanelEmpty
                  title="Sin invitaciones pendientes"
                  description="Cuando invites a alguien aparecerá aquí hasta que acepte o caduque en 48 horas."
                />
              </div>
            ) : (
              <ul className="mt-3 flex flex-col divide-y divide-border">
                {loaderData.invitations.map((invitation) => (
                  <li
                    key={invitation.id}
                    className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate font-medium">{invitation.email}</p>
                        <StatusBadge tone="neutral">
                          {storeRoleLabel(invitation.role)}
                        </StatusBadge>
                      </div>
                      <p className="text-xs text-text-muted">
                        Expira: {formatInvitationExpiry(invitation.expiresAt)}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <fetcher.Form method="post">
                        <input type="hidden" name="intent" value="resend" />
                        <input type="hidden" name="invitationId" value={invitation.id} />
                        <Button
                          type="submit"
                          variant="secondary"
                          size="sm"
                          className="min-h-10"
                          loading={pending}
                        >
                          Reenviar
                        </Button>
                      </fetcher.Form>
                      <ConfirmDeleteDialog
                        triggerLabel="Cancelar"
                        triggerClassName="min-h-10"
                        title={`Cancelar invitación para “${invitation.email}”`}
                        description="El enlace enviado dejará de ser válido."
                        confirmLabel="Cancelar invitación"
                        intent="revoke"
                        fields={{ invitationId: invitation.id }}
                        disabled={pending}
                        loading={pending}
                        fetcher={fetcher}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </PanelCard>
        </div>
      </div>
    </div>
  );
}
