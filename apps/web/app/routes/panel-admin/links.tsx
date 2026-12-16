import {
  createPanelStoreLink,
  deletePanelStoreLink,
  listPanelStoreLinks,
  reorderPanelStoreLinks,
  updatePanelStoreLink,
} from "@tucatalogo/api-client";
import { documentUrl } from "@tucatalogo/shared";
import { storeLinkCreateSchema, storeLinkUpdateSchema } from "@tucatalogo/types";
import { Button, Input } from "@tucatalogo/ui";
import { Form, data, useActionData, useNavigation } from "react-router";

import type { Route } from "./+types/links";

import {
  ConfirmDeleteDialog,
  Field,
  PanelAlert,
  PanelCard,
  PanelEmpty,
  PanelFlash,
  PanelPageHeader,
} from "~/components/panel/panel-ui";
import {
  moveItem,
  panelFlashMessage,
  type PanelActionData,
} from "~/lib/panel";
import {
  panelActionError,
  redirectTo,
  requirePanelContext,
} from "~/lib/panel.server";
import { throwApiFailure } from "~/lib/runtime.server";
import { panelHref } from "~/lib/urls";

function errorsFromZod(error: { issues: { path: PropertyKey[]; message: string }[] }) {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.map(String).join(".") || "link";
    if (!fieldErrors[key]) fieldErrors[key] = issue.message;
  }
  return fieldErrors;
}

export async function loader({ request }: Route.LoaderArgs) {
  const context = await requirePanelContext(request);
  try {
    const links = await listPanelStoreLinks(context.runtime.api, {
      storeSlug: context.slug,
      cookie: context.cookie,
      clientIp: request.headers.get("cf-connecting-ip") ?? undefined,
    });
    return {
      siteId: context.siteId,
      items: links.items,
      limit: links.limit,
      flash: panelFlashMessage(documentUrl(request).searchParams.get("ok")),
    };
  } catch (error) {
    throwApiFailure(context.runtime, error, "panel.links_failed");
  }
}

export function meta() {
  return [
    { title: "Enlaces · Panel" },
    { name: "robots", content: "noindex, nofollow" },
  ];
}

export async function action({ request }: Route.ActionArgs) {
  const context = await requirePanelContext(request);
  const form = await request.formData();
  const intent = String(form.get("intent") ?? "");
  const apiContext = {
    storeSlug: context.slug,
    cookie: context.cookie,
    clientIp: request.headers.get("cf-connecting-ip") ?? undefined,
  };
  const flash = (code: string) =>
    redirectTo(panelHref("enlaces", { siteId: context.siteId, query: { ok: code } }));

  if (intent === "create") {
    const parsed = storeLinkCreateSchema.safeParse({
      label: String(form.get("label") ?? "").trim(),
      url: String(form.get("url") ?? "").trim(),
    });
    if (!parsed.success) {
      return data(
        {
          ok: false as const,
          intent,
          formError: "Revisa los datos del enlace.",
          fieldErrors: errorsFromZod(parsed.error),
        },
        { status: 400 },
      );
    }
    try {
      await createPanelStoreLink(context.runtime.api, apiContext, parsed.data);
      return flash("link-created");
    } catch (error) {
      const mapped = panelActionError(error, "No pudimos crear el enlace.");
      return data({ ok: false as const, intent, ...mapped }, { status: mapped.status });
    }
  }

  if (intent === "update") {
    const linkId = String(form.get("linkId") ?? "").trim();
    const parsed = storeLinkUpdateSchema.safeParse({
      label: String(form.get("label") ?? "").trim(),
      url: String(form.get("url") ?? "").trim(),
    });
    if (!linkId || !parsed.success) {
      return data(
        {
          ok: false as const,
          intent,
          linkId,
          formError: "Revisa los datos del enlace.",
          fieldErrors: parsed.success ? {} : errorsFromZod(parsed.error),
        },
        { status: 400 },
      );
    }
    try {
      await updatePanelStoreLink(context.runtime.api, apiContext, linkId, parsed.data);
      return flash("link-updated");
    } catch (error) {
      const mapped = panelActionError(error, "No pudimos actualizar el enlace.");
      return data({ ok: false as const, intent, linkId, ...mapped }, { status: mapped.status });
    }
  }

  if (intent === "delete") {
    const linkId = String(form.get("linkId") ?? "").trim();
    if (!linkId || form.get("confirm") !== "eliminar") {
      return data(
        { ok: false as const, intent, formError: "Confirma la eliminación del enlace." },
        { status: 400 },
      );
    }
    try {
      await deletePanelStoreLink(context.runtime.api, apiContext, linkId);
      return flash("link-deleted");
    } catch (error) {
      const mapped = panelActionError(error, "No pudimos eliminar el enlace.");
      return data({ ok: false as const, intent, ...mapped }, { status: mapped.status });
    }
  }

  if (intent === "reorder") {
    const linkId = String(form.get("linkId") ?? "").trim();
    const direction = form.get("direction") === "up" ? "up" : "down";
    if (!linkId) {
      return data({ ok: false as const, intent, formError: "Falta el enlace." }, { status: 400 });
    }
    try {
      const current = await listPanelStoreLinks(context.runtime.api, apiContext);
      const next = moveItem(
        current.items.map((item) => item.id),
        linkId,
        direction,
      );
      if (!next) {
        return data(
          { ok: false as const, intent, formError: "El enlace ya está en el extremo." },
          { status: 400 },
        );
      }
      await reorderPanelStoreLinks(context.runtime.api, apiContext, { ids: next });
      return flash("link-reordered");
    } catch (error) {
      const mapped = panelActionError(error, "No pudimos reordenar los enlaces.");
      return data({ ok: false as const, intent, ...mapped }, { status: mapped.status });
    }
  }

  return data({ ok: false as const, intent, formError: "Acción no reconocida." }, { status: 400 });
}

const BUTTON_INPUT_CLASS = "font-mono";

export default function PanelLinks({ loaderData }: Route.ComponentProps) {
  const actionData = useActionData<PanelActionData>();
  const navigation = useNavigation();
  const pending = navigation.state === "submitting";
  const error = actionData?.formError;
  const actionIntent = actionData?.intent;
  const createFieldErrors =
    actionIntent === "create" ? (actionData?.fieldErrors ?? {}) : {};
  const updateLinkId = actionIntent === "update" ? actionData?.linkId : undefined;
  const limitReached = loaderData.items.length >= loaderData.limit;

  return (
    <div className="flex flex-col gap-5">
      <PanelPageHeader
        eyebrow="Página de inicio"
        title="Enlaces"
        description={
          <p>
            {loaderData.items.length} de {loaderData.limit} enlaces. Aparecen como botones en la
            página de inicio de tu tienda, en este orden.
          </p>
        }
      />

      <PanelFlash message={loaderData.flash} />
      {error ? <PanelAlert tone="danger" title="La acción no se completó">{error}</PanelAlert> : null}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <PanelCard>
          <h2 className="font-heading text-base font-semibold">Nuevo enlace</h2>
          <p className="mt-1 text-sm text-text-muted">
            Usa una URL externa (http o https) o una ruta interna de tu tienda, como /catalogo.
          </p>
          {limitReached ? (
            <div className="mt-3">
              <PanelAlert tone="warning" title="Límite de enlaces alcanzado">
                <p>
                  Has alcanzado el máximo de {loaderData.limit} enlaces. Elimina uno para añadir
                  otro.
                </p>
              </PanelAlert>
            </div>
          ) : null}
          <Form method="post" className="mt-3 flex flex-col gap-3" noValidate>
            <input type="hidden" name="intent" value="create" />
            <Field
              id="link-label"
              label="Texto del botón"
              error={createFieldErrors.label}
              hint="Máximo 40 caracteres."
              required
            >
              <Input
                id="link-label"
                name="label"
                maxLength={40}
                required
                invalid={Boolean(createFieldErrors.label)}
                aria-describedby={
                  createFieldErrors.label ? "link-label-error" : "link-label-hint"
                }
              />
            </Field>
            <Field
              id="link-url"
              label="URL o ruta"
              error={createFieldErrors.url}
              hint="Empieza por http://, https:// o por una ruta interna como /catalogo."
              required
            >
              <Input
                id="link-url"
                name="url"
                maxLength={500}
                required
                placeholder="https://… o /catalogo"
                invalid={Boolean(createFieldErrors.url)}
                aria-describedby={createFieldErrors.url ? "link-url-error" : "link-url-hint"}
                className={BUTTON_INPUT_CLASS}
              />
            </Field>
            <div>
              <Button type="submit" disabled={pending || limitReached}>
                Añadir enlace
              </Button>
            </div>
          </Form>
        </PanelCard>

        <div className="flex flex-col gap-3">
          {loaderData.items.length === 0 ? (
            <PanelEmpty
              title="Sin enlaces"
              description="Los enlaces aparecen como botones en la página de inicio de tu tienda. Añade el primero para destacar tu catálogo o tus redes."
            />
          ) : (
            <ul className="flex flex-col gap-3">
              {loaderData.items.map((link, index) => {
                const isFirst = index === 0;
                const isLast = index === loaderData.items.length - 1;
                const editingErrors =
                  updateLinkId === link.id ? (actionData?.fieldErrors ?? {}) : {};
                const hasEditingErrors = Boolean(
                  editingErrors.label || editingErrors.url,
                );
                return (
                  <li key={link.id}>
                    <PanelCard as="article">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-medium">{link.label}</p>
                          <p className="truncate font-mono text-xs text-text-muted">{link.url}</p>
                        </div>
                        <div className="flex items-center gap-1">
                          <Form method="post">
                            <input type="hidden" name="intent" value="reorder" />
                            <input type="hidden" name="linkId" value={link.id} />
                            <input type="hidden" name="direction" value="up" />
                            <Button
                              type="submit"
                              variant="ghost"
                              size="icon"
                              disabled={pending || isFirst}
                              aria-label={`Subir ${link.label}`}
                            >
                              ↑
                            </Button>
                          </Form>
                          <Form method="post">
                            <input type="hidden" name="intent" value="reorder" />
                            <input type="hidden" name="linkId" value={link.id} />
                            <input type="hidden" name="direction" value="down" />
                            <Button
                              type="submit"
                              variant="ghost"
                              size="icon"
                              disabled={pending || isLast}
                              aria-label={`Bajar ${link.label}`}
                            >
                              ↓
                            </Button>
                          </Form>
                          <ConfirmDeleteDialog
                            triggerLabel="Eliminar"
                            title={`Eliminar “${link.label}”`}
                            description="El enlace dejará de aparecer en la página de inicio de tu tienda."
                            confirmLabel="Eliminar enlace"
                            intent="delete"
                            fields={{ linkId: link.id }}
                            disabled={pending}
                          />
                        </div>
                      </div>

                      <details className="mt-3" open={hasEditingErrors ? true : undefined}>
                        <summary className="cursor-pointer text-sm font-medium text-primary">
                          Editar texto o URL
                        </summary>
                        <Form method="post" className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-end">
                          <input type="hidden" name="intent" value="update" />
                          <input type="hidden" name="linkId" value={link.id} />
                          <Field
                            id={`link-label-${link.id}`}
                            label="Texto del botón"
                            error={editingErrors.label}
                            className="flex-1"
                          >
                            <Input
                              id={`link-label-${link.id}`}
                              name="label"
                              defaultValue={link.label}
                              maxLength={40}
                              required
                              invalid={Boolean(editingErrors.label)}
                              aria-describedby={
                                editingErrors.label
                                  ? `link-label-${link.id}-error`
                                  : undefined
                              }
                            />
                          </Field>
                          <Field
                            id={`link-url-${link.id}`}
                            label="URL o ruta"
                            error={editingErrors.url}
                            className="flex-1"
                          >
                            <Input
                              id={`link-url-${link.id}`}
                              name="url"
                              defaultValue={link.url}
                              maxLength={500}
                              required
                              invalid={Boolean(editingErrors.url)}
                              aria-describedby={
                                editingErrors.url ? `link-url-${link.id}-error` : undefined
                              }
                              className={BUTTON_INPUT_CLASS}
                            />
                          </Field>
                          <div>
                            <Button type="submit" variant="secondary" size="sm" disabled={pending}>
                              Guardar
                            </Button>
                          </div>
                        </Form>
                      </details>
                    </PanelCard>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
