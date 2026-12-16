import { ApiClientError, loginConsole, readConsoleSession } from "@tucatalogo/api-client";
import { consoleLoginSchema } from "@tucatalogo/types";
import { Button } from "@tucatalogo/ui";
import { data, Form, Link, redirect, useActionData, useNavigation } from "react-router";

import { Alert } from "../components/alert";
import { AuthShell } from "../components/auth-shell";
import { TextField } from "../components/field";
import { apiContext, getApi } from "../lib/api.server";
import { consoleErrorCopy, fieldErrorsFrom, statusFromApiError } from "../lib/errors";
import { consoleChallengeCookies, consoleResponseHeaders } from "../lib/http.server";
import { consoleMeta } from "../lib/social";
import type { Route } from "./+types/login";

type LoginActionData = {
  ok: false;
  errors: Record<string, string>;
  message: string;
};

export async function loader({ request }: Route.LoaderArgs) {
  const api = getApi();

  try {
    const session = await readConsoleSession(api, apiContext(request));
    throw redirect("/", { headers: consoleResponseHeaders(session.setCookies) });
  } catch (error) {
    if (error instanceof ApiClientError) {
      if (error.status === 403 && error.reason === "TWO_FACTOR_REQUIRED") {
        throw redirect("/2fa");
      }
      if (error.status !== 401) throw error;
      return data({}, { headers: consoleResponseHeaders() });
    }
    throw error;
  }
}

export async function action({ request }: Route.ActionArgs) {
  const form = await request.formData();
  const parsed = consoleLoginSchema.safeParse(Object.fromEntries(form));

  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "form");
      if (!errors[key]) errors[key] = issue.message;
    }
    return data<LoginActionData>(
      { ok: false, errors, message: "Revisa el formulario." },
      { status: 400, headers: consoleResponseHeaders() },
    );
  }

  const api = getApi();
  let result;
  try {
    result = await loginConsole(api, parsed.data, apiContext(request));
  } catch (error) {
    return data<LoginActionData>(
      {
        ok: false,
        errors: fieldErrorsFrom(error),
        message: consoleErrorCopy(error, "No pudimos iniciar sesión. Inténtalo de nuevo."),
      },
      { status: statusFromApiError(error), headers: consoleResponseHeaders() },
    );
  }

  // When 2FA is enabled, forward ONLY the `console.two_factor` challenge cookie.
  if (result.twoFactorRequired) {
    return redirect("/2fa", {
      headers: consoleResponseHeaders(consoleChallengeCookies(result.setCookies)),
    });
  }

  return redirect("/", {
    headers: consoleResponseHeaders(result.setCookies),
  });
}

export function meta() {
  return consoleMeta({
    title: "Iniciar sesión · Console TuCatálogo",
    path: "/login",
  });
}

export default function Login() {
  const actionData = useActionData<LoginActionData>();
  const navigation = useNavigation();
  const busy = navigation.state === "submitting";

  return (
    <AuthShell
      title="Acceso al console"
      description="Backoffice de TuCatálogo. Inicia sesión con tu cuenta de administrador."
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link to="/recuperar" className="font-medium text-primary hover:underline">
            ¿Olvidaste tu contraseña?
          </Link>
          <Link to="/init" className="text-xs text-text-muted underline underline-offset-4">
            Alta inicial
          </Link>
        </div>
      }
    >
      <Form method="post" className="grid gap-4" noValidate>
        {actionData && !actionData.ok ? (
          <Alert tone="error" title="No se pudo iniciar sesión">
            {actionData.message}
          </Alert>
        ) : null}

        <TextField
          id="email"
          name="email"
          label="Email"
          type="email"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          required
          error={actionData && !actionData.ok ? actionData.errors?.email : undefined}
        />
        <TextField
          id="password"
          name="password"
          label="Contraseña"
          type="password"
          autoComplete="current-password"
          required
          error={actionData && !actionData.ok ? actionData.errors?.password : undefined}
        />

        <Button type="submit" fullWidth disabled={busy}>
          {busy ? "Entrando…" : "Continuar"}
        </Button>
      </Form>
    </AuthShell>
  );
}
