import { ApiClientError, readConsoleSession, verifyConsoleTwoFactor } from "@tucatalogo/api-client";
import { twoFactorVerifySchema } from "@tucatalogo/types";
import { Button } from "@tucatalogo/ui";
import { useState } from "react";
import { data, Form, Link, redirect, useActionData, useNavigation } from "react-router";

import { Alert } from "../components/alert";
import { AuthShell } from "../components/auth-shell";
import { SelectField, TextField } from "../components/field";
import { apiContext, getApi } from "../lib/api.server";
import { describeApiError, fieldErrorsFrom, statusFromApiError } from "../lib/errors";
import { consoleResponseHeaders } from "../lib/http.server";
import type { Route } from "./+types/two-factor";

type TwoFactorActionData = {
  ok: false;
  message: string;
  fieldErrors?: Record<string, string>;
};

export async function loader({ request }: Route.LoaderArgs) {
  const api = getApi();

  try {
    const session = await readConsoleSession(api, apiContext(request));
    throw redirect("/", { headers: consoleResponseHeaders(session.setCookies) });
  } catch (error) {
    if (error instanceof ApiClientError) {
      if (
        error.status === 401 ||
        (error.status === 403 && error.reason === "TWO_FACTOR_REQUIRED")
      ) {
        return data({}, { headers: consoleResponseHeaders() });
      }
      throw error;
    }
    throw error;
  }
}

export async function action({ request }: Route.ActionArgs) {
  const form = await request.formData();
  const parsed = twoFactorVerifySchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) {
    return data<TwoFactorActionData>(
      {
        ok: false,
        message: "Revisa el código.",
        fieldErrors: { code: parsed.error.issues[0]?.message ?? "Revisa el código." },
      },
      { status: 400, headers: consoleResponseHeaders() },
    );
  }

  const api = getApi();
  let result;
  try {
    result = await verifyConsoleTwoFactor(api, parsed.data, apiContext(request));
  } catch (error) {
    const invalidCode =
      error instanceof ApiClientError &&
      error.status === 401 &&
      error.reason === "TWO_FACTOR_INVALID";

    return data<TwoFactorActionData>(
      {
        ok: false,
        message: describeApiError(error, "El código no es válido."),
        fieldErrors: invalidCode
          ? { code: "El código no es válido o ya se usó." }
          : fieldErrorsFrom(error),
      },
      {
        status: invalidCode ? 400 : statusFromApiError(error),
        headers: consoleResponseHeaders(),
      },
    );
  }

  if (result.setCookies.length === 0) {
    return data<TwoFactorActionData>(
      {
        ok: false,
        message: "El código era correcto, pero el API no emitió la sesión. Vuelve a intentarlo.",
      },
      { status: 502, headers: consoleResponseHeaders() },
    );
  }

  return redirect("/", { headers: consoleResponseHeaders(result.setCookies) });
}

export function meta() {
  return [{ title: "Verificación en dos pasos · Console TuCatálogo" }];
}

export default function TwoFactor() {
  const actionData = useActionData<TwoFactorActionData>();
  const navigation = useNavigation();
  const [codeType, setCodeType] = useState<"totp" | "backup">("totp");
  const busy = navigation.state === "submitting";

  return (
    <AuthShell
      title="Verificación en dos pasos"
      description="Introduce el código de tu app autenticadora o uno de los códigos de respaldo."
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Form method="post" action="/logout">
            <Button type="submit" variant="link" size="sm">
              Empezar de nuevo
            </Button>
          </Form>
          <Link to="/login" className="text-xs text-text-muted underline underline-offset-4">
            Volver al inicio de sesión
          </Link>
        </div>
      }
    >
      <Form method="post" className="grid gap-4" noValidate>
        {actionData && !actionData.ok ? (
          <Alert tone="error" title="Código no válido">
            {actionData.message}
          </Alert>
        ) : null}

        <SelectField
          id="type"
          name="type"
          label="Tipo de código"
          defaultValue="totp"
          onValueChange={(value) => setCodeType(value === "backup" ? "backup" : "totp")}
          options={[
            { value: "totp", label: "Código TOTP (6 dígitos)" },
            { value: "backup", label: "Código de respaldo" },
          ]}
        />

        <TextField
          id="code"
          name="code"
          label="Código"
          inputMode={codeType === "backup" ? "text" : "numeric"}
          autoComplete="one-time-code"
          autoCapitalize="none"
          spellCheck={false}
          minLength={6}
          maxLength={40}
          required
          autoFocus
          hint={
            codeType === "backup"
              ? "Cada código de respaldo sirve una sola vez."
              : "El código TOTP de 6 dígitos cambia cada 30 s."
          }
          error={actionData && !actionData.ok ? actionData.fieldErrors?.code : undefined}
        />

        <Button type="submit" fullWidth disabled={busy}>
          {busy ? "Verificando…" : "Verificar y entrar"}
        </Button>
      </Form>
    </AuthShell>
  );
}
