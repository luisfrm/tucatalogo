import {
  ApiClientError,
  acceptStoreInvitation,
  previewStoreInvitation,
} from "@tucatalogo/api-client";
import { documentUrl } from "@tucatalogo/shared";
import { memberInviteAcceptSchema, type MemberInvitePreview } from "@tucatalogo/types";
import { Button, Input, PasswordInput } from "@tucatalogo/ui";
import { Form, Link, data, useActionData, useNavigation } from "react-router";

import type { Route } from "./+types/invitacion";

import { Field, PanelAlert, PanelCard, StatusBadge } from "~/components/panel/panel-ui";
import {
  formatInvitationExpiry,
  isValidInvitationTokenFormat,
  readInvitationToken,
  storeRoleLabel,
} from "~/lib/panel";
import { panelErrorCopy, type PanelActionData } from "~/lib/panel-feedback";
import { panelActionFailure, redirectTo } from "~/lib/panel.server";
import { resolveStoreQuery, throwApiFailure } from "~/lib/runtime.server";
import { panelHref } from "~/lib/urls";

const HANDLED_INVITATION_REASONS = new Set([
  "INVITATION_INVALID",
  "INVITATION_EXPIRED",
  "INVITATION_ALREADY_USED",
  "INVITATION_REVOKED",
]);

export type InvitationLoaderData =
  | {
      state: "valid";
      slug: string;
      siteId: string | null;
      token: string;
      preview: MemberInvitePreview;
    }
  | {
      state: "error";
      slug: string;
      siteId: string | null;
      code: string;
      reason: string;
    };

/**
 * Public invitation acceptance route (`/panel-admin/invitacion?token=…`).
 * Lives outside the protected `app-layout`; validates the token format before
 * calling the API and maps #83 invitation states to Spanish copy without 500.
 */
export async function loader({ request }: Route.LoaderArgs): Promise<InvitationLoaderData> {
  const { slug, siteId, runtime } = resolveStoreQuery(request);
  const token = readInvitationToken(documentUrl(request));

  if (!token) {
    return {
      state: "error",
      slug,
      siteId,
      code: "VALIDATION_ERROR",
      reason: "INVITATION_INVALID",
    };
  }

  try {
    const preview = await previewStoreInvitation(runtime.api, token, {
      storeSlug: slug,
      clientIp: request.headers.get("cf-connecting-ip") ?? undefined,
    });
    return {
      state: "valid",
      slug,
      siteId,
      token,
      preview,
    };
  } catch (error) {
    if (error instanceof ApiClientError && error.status < 500) {
      const reason =
        error.reason && HANDLED_INVITATION_REASONS.has(error.reason)
          ? error.reason
          : "INVITATION_INVALID";
      return {
        state: "error",
        slug,
        siteId,
        code: error.code || "VALIDATION_ERROR",
        reason,
      };
    }
    throwApiFailure(runtime, error, "panel.invitation_preview_failed");
  }
}

export function meta({ loaderData }: Route.MetaArgs) {
  const storeName =
    loaderData?.state === "valid" ? loaderData.preview.store.name : loaderData?.slug ?? "Panel";
  return [
    { title: `Invitación · ${storeName}` },
    { name: "robots", content: "noindex, nofollow" },
  ];
}

export async function action({ request }: Route.ActionArgs) {
  const { runtime, slug, siteId } = resolveStoreQuery(request);
  const form = await request.formData();
  const rawToken = String(form.get("token") ?? "");
  const name = String(form.get("name") ?? "");
  const password = String(form.get("password") ?? "");
  const confirmation = String(form.get("passwordConfirmation") ?? "");

  if (!isValidInvitationTokenFormat(rawToken)) {
    return data(
      {
        ok: false as const,
        intent: "accept-invitation",
        code: "VALIDATION_ERROR",
        reason: "INVITATION_INVALID",
        status: 400,
        fieldErrors: {},
        values: { name },
      },
      { status: 400 },
    );
  }

  const parsed = memberInviteAcceptSchema.safeParse({
    token: rawToken.trim(),
    name,
    password,
  });
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path.map(String).join(".") || "name";
      if (!fieldErrors[key]) fieldErrors[key] = issue.message;
    }
    const tokenIssue = fieldErrors.token !== undefined;
    return data(
      {
        ok: false as const,
        intent: "accept-invitation",
        code: "VALIDATION_ERROR",
        ...(tokenIssue ? { reason: "INVITATION_INVALID" } : {}),
        status: 400,
        fieldErrors,
        values: { name },
      },
      { status: 400 },
    );
  }

  if (password !== confirmation) {
    return data(
      {
        ok: false as const,
        intent: "accept-invitation",
        code: "VALIDATION_ERROR",
        status: 400,
        fieldErrors: { passwordConfirmation: "Repite la misma contraseña." },
        values: { name },
      },
      { status: 400 },
    );
  }

  try {
    await acceptStoreInvitation(runtime.api, parsed.data, {
      storeSlug: slug,
      clientIp: request.headers.get("cf-connecting-ip") ?? undefined,
    });
  } catch (error) {
    const mapped = panelActionFailure(
      { runtime },
      "panel.invitation_accept_failed",
      error,
      "accept-invitation",
    );
    return data(
      { ...mapped, values: { name } },
      { status: mapped.status ?? 400 },
    );
  }

  return redirectTo(
    panelHref("login", { siteId, query: { ok: "invitation-accepted" } }),
  );
}

export default function PanelInvitationAccept({ loaderData }: Route.ComponentProps) {
  const actionData = useActionData<typeof action>() as PanelActionData | undefined;
  const navigation = useNavigation();
  const pending = navigation.state === "submitting";
  const fieldErrors: Record<string, string> =
    actionData?.ok === false ? actionData.fieldErrors ?? {} : {};
  const errorCopy =
    actionData?.ok === false ? panelErrorCopy(actionData.code, actionData.reason) : null;

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center gap-4 px-4 py-10">
      <div className="text-center">
        <p className="text-xs font-medium uppercase tracking-widest text-text-muted">
          panel-admin ·{" "}
          {loaderData.state === "valid" ? loaderData.preview.store.name : loaderData.slug}
        </p>
        <h1 className="mt-1 font-heading text-2xl font-semibold">
          {loaderData.state === "valid" ? "Únete al equipo" : "Invitación al panel"}
        </h1>
        <p className="mt-1 text-sm text-text-muted">
          {loaderData.state === "valid"
            ? `Completa tu cuenta para acceder al panel de ${loaderData.preview.store.name}.`
            : "Comprueba el estado de tu enlace de acceso."}
        </p>
      </div>

      <PanelCard>
        {loaderData.state === "error" ? (
          <div className="flex flex-col gap-4">
            <PanelAlert tone="danger" title="No pudimos validar la invitación">
              <p>{panelErrorCopy(loaderData.code, loaderData.reason)}</p>
            </PanelAlert>
            <Button asChild variant="secondary" fullWidth className="min-h-10">
              <Link to={panelHref("login", { siteId: loaderData.siteId })}>
                Ir a iniciar sesión
              </Link>
            </Button>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <dl className="flex flex-col gap-2 rounded-[var(--radius-md)] border border-border bg-surface-2 p-3 text-sm">
              <div className="flex items-center justify-between gap-3">
                <dt className="text-text-muted">Tienda</dt>
                <dd className="font-medium">{loaderData.preview.store.name}</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-text-muted">Correo</dt>
                <dd className="truncate font-mono text-xs">{loaderData.preview.email}</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-text-muted">Rol asignado</dt>
                <dd>
                  <StatusBadge tone="neutral">
                    {storeRoleLabel(loaderData.preview.role)}
                  </StatusBadge>
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-text-muted">Expira</dt>
                <dd className="text-xs text-text-muted">
                  {formatInvitationExpiry(loaderData.preview.expiresAt)}
                </dd>
              </div>
            </dl>

            <Form method="post" className="flex flex-col gap-4" noValidate>
              <input type="hidden" name="token" value={loaderData.token} />

              {errorCopy && Object.keys(fieldErrors).length === 0 ? (
                <PanelAlert tone="danger" title="No pudimos aceptar la invitación">
                  <p>{errorCopy}</p>
                </PanelAlert>
              ) : null}

              <Field
                id="invite-name"
                label="Tu nombre"
                error={fieldErrors.name}
                required
              >
                <Input
                  id="invite-name"
                  name="name"
                  autoComplete="name"
                  maxLength={80}
                  required
                  invalid={Boolean(fieldErrors.name)}
                  aria-describedby={fieldErrors.name ? "invite-name-error" : undefined}
                  defaultValue={actionData?.ok === false ? actionData.values?.name ?? "" : ""}
                />
              </Field>

              <Field
                id="invite-password"
                label="Contraseña"
                hint="Mínimo 8 caracteres."
                error={fieldErrors.password}
                required
              >
                <PasswordInput
                  id="invite-password"
                  name="password"
                  autoComplete="new-password"
                  minLength={8}
                  required
                  invalid={Boolean(fieldErrors.password)}
                  aria-describedby={
                    fieldErrors.password ? "invite-password-error" : "invite-password-hint"
                  }
                />
              </Field>

              <Field
                id="invite-password-confirmation"
                label="Repite la contraseña"
                error={fieldErrors.passwordConfirmation}
                required
              >
                <PasswordInput
                  id="invite-password-confirmation"
                  name="passwordConfirmation"
                  autoComplete="new-password"
                  minLength={8}
                  required
                  invalid={Boolean(fieldErrors.passwordConfirmation)}
                  aria-describedby={
                    fieldErrors.passwordConfirmation
                      ? "invite-password-confirmation-error"
                      : undefined
                  }
                />
              </Field>

              <Button type="submit" fullWidth loading={pending}>
                Aceptar invitación
              </Button>
              {pending ? (
                <p role="status" className="text-center text-xs text-text-muted">
                  Guardando…
                </p>
              ) : null}
            </Form>
          </div>
        )}
      </PanelCard>
    </main>
  );
}
