import {
  confirmConsoleTwoFactor,
  disableConsoleTwoFactor,
  enableConsoleTwoFactor,
} from "@tucatalogo/api-client";
import {
  twoFactorConfirmSchema,
  twoFactorDisableSchema,
  twoFactorEnableSchema,
  type TwoFactorEnableResponse,
} from "@tucatalogo/types";
import { documentUrl } from "@tucatalogo/shared";
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@tucatalogo/ui";
import { useEffect, useState } from "react";
import { data, Form, redirect, useActionData, useLoaderData, useNavigation } from "react-router";

import { Alert } from "../components/alert";
import { TextField } from "../components/field";
import { PageHeader } from "../components/page-header";
import { ProtectedRouteError } from "../components/route-error";
import { BackupCodes, TotpSetupBlock } from "../components/secret-block";
import { apiContext, getApi } from "../lib/api.server";
import { consoleErrorCopy, fieldErrorsFrom, statusFromApiError } from "../lib/errors";
import { consoleResponseHeaders } from "../lib/http.server";
import { requireConsoleSession, rethrowAuthRedirect } from "../lib/session.server";
import type { Route } from "./+types/settings";

type SettingsActionData =
  | {
      ok: true;
      intent: "enable";
      setup: TwoFactorEnableResponse;
    }
  | {
      ok: false;
      intent: "enable" | "confirm" | "disable";
      message: string;
      fieldErrors?: Record<string, string>;
    };

export async function loader({ request }: Route.LoaderArgs) {
  const api = getApi();
  const context = apiContext(request);
  const session = await requireConsoleSession(api, context);
  const url = documentUrl(request);
  const status = url.searchParams.get("estado");

  return data(
    {
      admin: session.data.admin,
      notice:
        status === "2fa-activado"
          ? "enabled"
          : status === "2fa-desactivado"
            ? "disabled"
            : null,
    },
    { headers: consoleResponseHeaders(session.setCookies) },
  );
}

export async function action({ request }: Route.ActionArgs) {
  const api = getApi();
  const context = apiContext(request);
  await requireConsoleSession(api, context);

  const form = await request.formData();
  const intent = form.get("intent");

  if (intent === "enable") {
    const parsed = twoFactorEnableSchema.safeParse(Object.fromEntries(form));
    if (!parsed.success) {
      return data<SettingsActionData>(
        {
          ok: false,
          intent: "enable",
          message: "Escribe tu contraseña actual para continuar.",
          fieldErrors: {
            password: parsed.error.issues[0]?.message ?? "Escribe tu contraseña actual.",
          },
        },
        { status: 400, headers: consoleResponseHeaders() },
      );
    }

    try {
      const setup = await enableConsoleTwoFactor(api, parsed.data, context);
      return data<SettingsActionData>(
        { ok: true, intent: "enable", setup },
        { headers: consoleResponseHeaders() },
      );
    } catch (error) {
      rethrowAuthRedirect(error);
      return data<SettingsActionData>(
        {
          ok: false,
          intent: "enable",
          message: consoleErrorCopy(error, "No pudimos iniciar la configuración del autenticador."),
          fieldErrors: fieldErrorsFrom(error),
        },
        { status: statusFromApiError(error), headers: consoleResponseHeaders() },
      );
    }
  }

  if (intent === "confirm") {
    const parsed = twoFactorConfirmSchema.safeParse(Object.fromEntries(form));
    if (!parsed.success) {
      return data<SettingsActionData>(
        {
          ok: false,
          intent: "confirm",
          message: "Introduce el código de 6 dígitos de tu app autenticadora.",
          fieldErrors: {
            code: parsed.error.issues[0]?.message ?? "El código debe tener 6 dígitos.",
          },
        },
        { status: 400, headers: consoleResponseHeaders() },
      );
    }

    try {
      const result = await confirmConsoleTwoFactor(api, parsed.data, context);
      return redirect("/configuracion?estado=2fa-activado", {
        headers: consoleResponseHeaders(result.setCookies),
      });
    } catch (error) {
      rethrowAuthRedirect(error);
      return data<SettingsActionData>(
        {
          ok: false,
          intent: "confirm",
          message: consoleErrorCopy(error, "El código no es válido."),
          fieldErrors: { code: "El código no coincide. Comprueba la hora de tu dispositivo." },
        },
        { status: statusFromApiError(error), headers: consoleResponseHeaders() },
      );
    }
  }

  if (intent === "disable") {
    const parsed = twoFactorDisableSchema.safeParse(Object.fromEntries(form));
    if (!parsed.success) {
      return data<SettingsActionData>(
        {
          ok: false,
          intent: "disable",
          message: "Escribe tu contraseña actual para desactivar el 2FA.",
          fieldErrors: {
            password: parsed.error.issues[0]?.message ?? "Escribe tu contraseña actual.",
          },
        },
        { status: 400, headers: consoleResponseHeaders() },
      );
    }

    try {
      const result = await disableConsoleTwoFactor(api, parsed.data, context);
      return redirect("/configuracion?estado=2fa-desactivado", {
        headers: consoleResponseHeaders(result.setCookies),
      });
    } catch (error) {
      rethrowAuthRedirect(error);
      return data<SettingsActionData>(
        {
          ok: false,
          intent: "disable",
          message: consoleErrorCopy(error, "No pudimos desactivar la autenticación en dos pasos."),
          fieldErrors: fieldErrorsFrom(error),
        },
        { status: statusFromApiError(error), headers: consoleResponseHeaders() },
      );
    }
  }

  return data<SettingsActionData>(
    { ok: false, intent: "enable", message: "Acción no reconocida." },
    { status: 400, headers: consoleResponseHeaders() },
  );
}

export function meta() {
  return [{ title: "Configuración · Console TuCatálogo" }];
}

export default function ConsoleSettings() {
  const { admin, notice } = useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();
  const navigation = useNavigation();

  const [pendingSetup, setPendingSetup] = useState<TwoFactorEnableResponse | null>(null);

  useEffect(() => {
    if (actionData?.ok && actionData.intent === "enable") {
      setPendingSetup(actionData.setup);
    }
  }, [actionData]);

  useEffect(() => {
    if (admin.twoFactorEnabled) {
      setPendingSetup(null);
    }
  }, [admin.twoFactorEnabled]);

  const busyIntent =
    navigation.state === "submitting" ? navigation.formData?.get("intent") : null;
  const setup =
    actionData?.ok && actionData.intent === "enable" ? actionData.setup : pendingSetup;
  const enableError =
    actionData && !actionData.ok && actionData.intent === "enable" ? actionData : null;
  const confirmError =
    actionData && !actionData.ok && actionData.intent === "confirm" ? actionData : null;
  const disableError =
    actionData && !actionData.ok && actionData.intent === "disable" ? actionData : null;

  return (
    <div className="grid gap-5">
      <PageHeader
        title="Configuración"
        description="Cuenta del administrador y seguridad de acceso al console."
      />

      {notice === "enabled" ? (
        <Alert tone="success" title="Autenticación en dos pasos activada">
          A partir del próximo inicio de sesión se pedirá el código de tu app autenticadora o un
          código de respaldo.
        </Alert>
      ) : null}

      {notice === "disabled" ? (
        <Alert tone="info" title="Autenticación en dos pasos desactivada">
          Tu cuenta volverá a iniciar sesión solo con email y contraseña. Puedes activarla de nuevo
          cuando lo necesites.
        </Alert>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:items-start">
        <Card>
          <CardHeader>
            <CardTitle>Cuenta</CardTitle>
            <CardDescription>Administrador único del backoffice.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 text-sm">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-text-muted">
                Nombre
              </p>
              <p className="mt-0.5 font-medium text-text">{admin.name}</p>
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-text-muted">
                Email
              </p>
              <p className="mt-0.5 break-all font-mono text-xs text-text">{admin.email}</p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
            <div className="grid gap-1">
              <CardTitle>Autenticación en dos pasos (2FA)</CardTitle>
              <CardDescription>
                Protege el acceso al console con códigos TOTP temporales desde tu teléfono o gestor
                de contraseñas.
              </CardDescription>
            </div>
            <Badge variant={admin.twoFactorEnabled ? "success" : "warning"}>
              {admin.twoFactorEnabled ? "Activa" : "Desactivada"}
            </Badge>
          </CardHeader>

          <CardContent className="grid gap-5">
            {admin.twoFactorEnabled ? (
              <>
                <Alert tone="success" title="2FA activo en tu cuenta">
                  Tu acceso está protegido con una app autenticadora y códigos de respaldo de un
                  solo uso.
                </Alert>

                <Form method="post" className="grid gap-4 border-t border-border pt-4" noValidate>
                  <input type="hidden" name="intent" value="disable" />
                  <div className="grid gap-1">
                    <h3 className="text-sm font-semibold text-text">Desactivar autenticación 2FA</h3>
                    <p className="text-xs text-text-muted">
                      Confirma tu contraseña actual para desactivar el segundo factor. Se invalidará
                      el secreto anterior y los códigos de respaldo.
                    </p>
                  </div>

                  {disableError ? (
                    <Alert tone="error" title="No se pudo desactivar el 2FA">
                      {disableError.message}
                    </Alert>
                  ) : null}

                  <div className="max-w-sm">
                    <TextField
                      id="disable-password"
                      name="password"
                      label="Contraseña actual"
                      type="password"
                      autoComplete="current-password"
                      required
                      error={disableError?.fieldErrors?.password}
                    />
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="submit"
                      variant="danger"
                      size="sm"
                      disabled={busyIntent === "disable"}
                    >
                      {busyIntent === "disable" ? "Desactivando…" : "Desactivar 2FA"}
                    </Button>
                  </div>
                </Form>
              </>
            ) : setup ? (
              <div className="grid gap-5">
                <Alert tone="info" title="Configuración pendiente de confirmación">
                  El 2FA todavía <strong>no está activo</strong>. Añade la cuenta en tu autenticador
                  y verifica un código de 6 dígitos abajo para activarlo.
                </Alert>

                <TotpSetupBlock
                  totpUri={setup.totpUri}
                  secret={setup.secret}
                  issuer={setup.issuer}
                  account={setup.account}
                />

                <BackupCodes codes={setup.backupCodes} />

                <Form method="post" className="grid gap-4 border-t border-border pt-4" noValidate>
                  <input type="hidden" name="intent" value="confirm" />
                  <p className="text-sm font-semibold text-text">
                    2. Verifica un código para activar
                  </p>

                  {confirmError ? (
                    <Alert tone="error" title="No se pudo confirmar el código">
                      {confirmError.message}
                    </Alert>
                  ) : null}

                  <div className="max-w-xs">
                    <TextField
                      id="confirm-code"
                      name="code"
                      label="Código de 6 dígitos"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      autoCapitalize="none"
                      spellCheck={false}
                      minLength={6}
                      maxLength={6}
                      required
                      autoFocus
                      hint="Introduce el código actual que muestra tu app autenticadora."
                      error={confirmError?.fieldErrors?.code}
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button type="submit" disabled={busyIntent === "confirm"}>
                      {busyIntent === "confirm" ? "Verificando…" : "Confirmar y activar 2FA"}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => setPendingSetup(null)}
                      disabled={busyIntent === "confirm"}
                    >
                      Cancelar
                    </Button>
                  </div>
                </Form>
              </div>
            ) : (
              <Form method="post" className="grid gap-4" noValidate>
                <input type="hidden" name="intent" value="enable" />
                <p className="text-xs leading-relaxed text-text-muted">
                  Compatible con <strong>Microsoft Authenticator</strong>, Google Authenticator,
                  1Password, Bitwarden y Aegis. Confirma tu contraseña para generar el código QR y
                  los códigos de respaldo.
                </p>

                {enableError ? (
                  <Alert tone="error" title="No se pudo iniciar la configuración">
                    {enableError.message}
                  </Alert>
                ) : null}

                <div className="max-w-sm">
                  <TextField
                    id="enable-password"
                    name="password"
                    label="Contraseña actual"
                    type="password"
                    autoComplete="current-password"
                    required
                    error={enableError?.fieldErrors?.password}
                  />
                </div>

                <div>
                  <Button type="submit" disabled={busyIntent === "enable"}>
                    {busyIntent === "enable" ? "Generando QR…" : "Configurar autenticador"}
                  </Button>
                </div>
              </Form>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  return <ProtectedRouteError error={error} />;
}
