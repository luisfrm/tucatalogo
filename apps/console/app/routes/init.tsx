import { ApiClientError, getConsoleInitStatus, initConsole } from "@tucatalogo/api-client";
import { consoleInitSchema } from "@tucatalogo/types";
import { Button } from "@tucatalogo/ui";
import { data, Form, Link, redirect, useActionData, useLoaderData, useNavigation } from "react-router";

import { Alert } from "../components/alert";
import { AuthShell } from "../components/auth-shell";
import { TextField } from "../components/field";
import { apiContext, getApi } from "../lib/api.server";
import { consoleErrorCopy } from "../lib/errors";
import { consoleResponseHeaders } from "../lib/http.server";
import { validatePasswordPair } from "../lib/validation.server";
import type { Route } from "./+types/init";

type InitActionData = {
  ok: false;
  consumed?: true;
  errors: Record<string, string>;
  message: string;
};

export async function loader() {
  const api = getApi();
  const status = await getConsoleInitStatus(api);
  return data({ available: status.available }, { headers: consoleResponseHeaders() });
}

export async function action({ request }: Route.ActionArgs) {
  const form = await request.formData();
  const parsed = consoleInitSchema.safeParse(Object.fromEntries(form));

  const errors: Record<string, string> = {};
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "form");
      if (!errors[key]) errors[key] = issue.message;
    }
  }

  const password = validatePasswordPair(form.get("password"), form.get("confirmPassword"));
  if (!password.ok) {
    errors.confirmPassword = password.message;
  }

  if (!parsed.success || Object.keys(errors).length > 0) {
    return data<InitActionData>(
      { ok: false, errors, message: "Revisa los datos del formulario." },
      { status: 400, headers: consoleResponseHeaders() },
    );
  }

  const api = getApi();
  let result;
  try {
    result = await initConsole(api, parsed.data, apiContext(request));
  } catch (error) {
    if (error instanceof ApiClientError) {
      if (error.status === 410 || error.reason === "INIT_CONSUMED") {
        return data<InitActionData>(
          {
            ok: false,
            consumed: true,
            errors: {},
            message: "El alta inicial ya se completó. Inicia sesión con el admin existente.",
          },
          { status: 410, headers: consoleResponseHeaders() },
        );
      }
      return data<InitActionData>(
        {
          ok: false,
          errors: {},
          message: consoleErrorCopy(error, "No pudimos crear el administrador."),
        },
        { status: error.status >= 500 ? 500 : 400, headers: consoleResponseHeaders() },
      );
    }
    throw error;
  }

  return redirect("/", { headers: consoleResponseHeaders(result.setCookies) });
}

export function meta() {
  return [{ title: "Alta inicial · Console TuCatálogo" }];
}

export default function InitConsole() {
  const { available } = useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();
  const navigation = useNavigation();
  const busy = navigation.state === "submitting";

  if (!available || (actionData && !actionData.ok && "consumed" in actionData && actionData.consumed)) {
    return (
      <AuthShell
        title="Alta inicial cerrada"
        description="Este formulario deja de existir en cuanto hay un administrador."
        footer={
          <Link to="/login" className="font-medium text-primary hover:underline">
            Ir a iniciar sesión
          </Link>
        }
      >
        <Alert tone="info" title="410 · Gone">
          El alta inicial ya se completó. No hay ninguna interfaz para crear más administradores
          en el MVP.
        </Alert>
      </AuthShell>
    );
  }

  const fieldError = (key: string) =>
    actionData && !actionData.ok ? actionData.errors?.[key] : undefined;

  return (
    <AuthShell
      title="Alta inicial del console"
      description="Crea el único administrador del backoffice. Podrás activar el autenticador opcional luego desde Configuración."
      wide
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link to="/login" className="font-medium text-primary hover:underline">
            Ya tengo cuenta
          </Link>
          <span className="text-xs">El formulario se cierra tras el primer admin.</span>
        </div>
      }
    >
      <Form method="post" className="grid gap-4" noValidate>
        {actionData && !actionData.ok ? (
          <Alert tone="error" title="No se pudo completar el alta">
            {actionData.message}
            {actionData.errors && Object.keys(actionData.errors).length > 0 ? (
              <ul className="mt-1 list-inside list-disc text-xs">
                {Object.entries(actionData.errors).map(([field, message]) => (
                  <li key={field}>{message}</li>
                ))}
              </ul>
            ) : null}
          </Alert>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            id="name"
            name="name"
            label="Nombre"
            autoComplete="name"
            required
            error={fieldError("name")}
          />
          <TextField
            id="email"
            name="email"
            label="Email"
            type="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            required
            error={fieldError("email")}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            id="password"
            name="password"
            label="Contraseña"
            type="password"
            autoComplete="new-password"
            required
            hint="8–128 caracteres."
            error={fieldError("password")}
          />
          <TextField
            id="confirmPassword"
            name="confirmPassword"
            label="Confirmar contraseña"
            type="password"
            autoComplete="new-password"
            required
            error={fieldError("confirmPassword")}
          />
        </div>

        <Button type="submit" fullWidth disabled={busy}>
          {busy ? "Creando administrador…" : "Crear administrador"}
        </Button>
      </Form>
    </AuthShell>
  );
}
