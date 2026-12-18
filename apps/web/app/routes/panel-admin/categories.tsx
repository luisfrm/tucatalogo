import {
  createPanelCategory,
  deletePanelCategory,
  listPanelCategories,
  reorderPanelCategories,
  updatePanelCategory,
} from "@tucatalogo/api-client";
import { canWrite, documentUrl } from "@tucatalogo/shared";
import { categoryCreateSchema, categoryUpdateSchema } from "@tucatalogo/types";
import { Button, Input } from "@tucatalogo/ui";
import { useEffect, useState } from "react";
import { data, useFetcher } from "react-router";

import type { Route } from "./+types/categories";

import {
  ConfirmDeleteDialog,
  Field,
  PanelCard,
  PanelEmpty,
  PanelFlash,
  PanelPageHeader,
} from "~/components/panel/panel-ui";
import {
  panelFlashMessage,
  slugifyCatalogName,
  type PanelActionData,
} from "~/lib/panel";
import { shouldResetNewCategoryForm, useMutationFeedback } from "~/lib/panel-feedback";
import {
  handlePanelLoaderError,
  panelActionFailure,
  requirePanelContext,
  requirePanelPermission,
} from "~/lib/panel.server";

function errorsFromZod(error: { issues: { path: PropertyKey[]; message: string }[] }) {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.map(String).join(".") || "name";
    if (!fieldErrors[key]) fieldErrors[key] = issue.message;
  }
  return fieldErrors;
}

export async function loader({ request }: Route.LoaderArgs) {
  const context = await requirePanelContext(request);
  requirePanelPermission(context, "categories", "read");
  try {
    const categories = await listPanelCategories(context.runtime.api, {
      storeSlug: context.slug,
      cookie: context.cookie,
      clientIp: request.headers.get("cf-connecting-ip") ?? undefined,
    });
    return {
      role: context.role,
      siteId: context.siteId,
      items: categories.items,
      flash: panelFlashMessage(documentUrl(request).searchParams.get("ok")),
    };
  } catch (error) {
    handlePanelLoaderError(request, context, error, "panel.categories_failed");
  }
}

export function meta() {
  return [
    { title: "Categorías · Panel" },
    { name: "robots", content: "noindex, nofollow" },
  ];
}

export async function action({ request }: Route.ActionArgs) {
  const context = await requirePanelContext(request);
  const form = await request.formData();
  const intent = String(form.get("intent") ?? "");
  if (!canWrite(context.role, "categories")) {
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
  const apiContext = {
    storeSlug: context.slug,
    cookie: context.cookie,
    clientIp: request.headers.get("cf-connecting-ip") ?? undefined,
  };
  const failure = (
    actionIntent: string,
    error: unknown,
    extra: Record<string, unknown> = {},
  ): ReturnType<typeof data> => {
    const mapped = panelActionFailure(
      context,
      "panel.categories_action_failed",
      error,
      actionIntent,
    );
    return data({ ...mapped, ...extra }, { status: mapped.status ?? 400 });
  };
  const validationFailure = (
    actionIntent: string,
    code: string,
    fieldErrors: Record<string, string> = {},
    extra: Record<string, unknown> = {},
  ): ReturnType<typeof data> =>
    data(
      { ok: false as const, intent: actionIntent, code, status: 400, fieldErrors, ...extra },
      { status: 400 },
    );

  if (intent === "create") {
    const parsed = categoryCreateSchema.safeParse({
      name: String(form.get("name") ?? "").trim(),
      slug: String(form.get("slug") ?? "").trim(),
    });
    if (!parsed.success) {
      return validationFailure(intent, "VALIDATION_ERROR", errorsFromZod(parsed.error));
    }
    try {
      await createPanelCategory(context.runtime.api, apiContext, parsed.data);
      return data({ ok: true as const, intent, code: "category-created" });
    } catch (error) {
      return failure(intent, error);
    }
  }

  if (intent === "update") {
    const categoryId = String(form.get("categoryId") ?? "");
    const parsed = categoryUpdateSchema.safeParse({
      name: String(form.get("name") ?? "").trim(),
      slug: String(form.get("slug") ?? "").trim(),
    });
    if (!categoryId) return validationFailure(intent, "MISSING_ID");
    if (!parsed.success) {
      return validationFailure(intent, "VALIDATION_ERROR", errorsFromZod(parsed.error), {
        categoryId,
      });
    }
    try {
      await updatePanelCategory(context.runtime.api, apiContext, categoryId, parsed.data);
      return data({ ok: true as const, intent, categoryId, code: "category-updated" });
    } catch (error) {
      return failure(intent, error, { categoryId });
    }
  }

  if (intent === "delete") {
    const categoryId = String(form.get("categoryId") ?? "");
    if (!categoryId) return validationFailure(intent, "MISSING_ID");
    if (form.get("confirm") !== "eliminar") {
      return validationFailure(intent, "CONFIRM_REQUIRED", {}, { categoryId });
    }
    try {
      await deletePanelCategory(context.runtime.api, apiContext, categoryId);
      return data({ ok: true as const, intent, categoryId, code: "category-deleted" });
    } catch (error) {
      return failure(intent, error, { categoryId });
    }
  }

  if (intent === "reorder") {
    const categoryId = String(form.get("categoryId") ?? "");
    const direction = form.get("direction") === "up" ? "up" : "down";
    if (!categoryId) return validationFailure(intent, "MISSING_ID");
    try {
      const current = await listPanelCategories(context.runtime.api, apiContext);
      const ids = current.items.map((item) => item.id);
      const index = ids.indexOf(categoryId);
      const swapWith = direction === "up" ? index - 1 : index + 1;
      if (index === -1 || swapWith < 0 || swapWith >= ids.length) {
        return validationFailure(intent, "REORDER_EXTREME");
      }
      const next = [...ids];
      [next[index], next[swapWith]] = [next[swapWith], next[index]];
      await reorderPanelCategories(context.runtime.api, apiContext, { ids: next });
      return data({ ok: true as const, intent, code: "category-reordered" });
    } catch (error) {
      return failure(intent, error);
    }
  }

  return validationFailure(intent, "UNKNOWN_INTENT");
}

export default function PanelCategories({ loaderData }: Route.ComponentProps) {
  const fetcher = useFetcher<PanelActionData>();
  const actionData = fetcher.data && !fetcher.data.ok ? fetcher.data : undefined;
  const actionFieldErrors = actionData?.fieldErrors ?? {};
  const fieldErrorsPainted = actionData
    ? (actionData.intent === "create" || actionData.intent === "update") &&
      Object.keys(actionFieldErrors).every((key) => key === "name" || key === "slug")
    : true;
  useMutationFeedback(fetcher.data, { fieldErrorsPainted });
  const pending = fetcher.state !== "idle";
  const fieldErrors =
    actionData?.intent === "create" ? actionData.fieldErrors ?? {} : {};
  const totalProducts = loaderData.items.reduce((sum, category) => sum + category.productCount, 0);
  const canEdit = canWrite(loaderData.role, "categories");
  const [newName, setNewName] = useState("");
  const [newSlug, setNewSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const effectiveNewSlug = slugTouched ? newSlug : slugifyCatalogName(newName);

  useEffect(() => {
    if (shouldResetNewCategoryForm(fetcher.data)) {
      setNewName("");
      setNewSlug("");
      setSlugTouched(false);
    }
  }, [fetcher.data]);

  return (
    <div className="flex flex-col gap-5">
      <PanelPageHeader
        eyebrow="Catálogo"
        title="Categorías"
        description={
          <p>
            {loaderData.items.length} {loaderData.items.length === 1 ? "categoría" : "categorías"} ·{" "}
            {totalProducts} productos asignados. El identificador es único dentro de tu tienda.
          </p>
        }
      />

      <PanelFlash message={loaderData.flash} />

      <div className={canEdit ? "grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]" : "flex flex-col gap-3"}>
        {canEdit ? (
          <PanelCard>
            <h2 className="font-heading text-base font-semibold">Nueva categoría</h2>
            <fetcher.Form method="post" className="mt-3 flex flex-col gap-3" noValidate>
              <input type="hidden" name="intent" value="create" />
              <Field id="category-name" label="Nombre" error={fieldErrors.name} required>
                <Input
                  id="category-name"
                  name="name"
                  value={newName}
                  onChange={(e) => setNewName(e.currentTarget.value)}
                  maxLength={80}
                  required
                  invalid={Boolean(fieldErrors.name)}
                  aria-describedby={fieldErrors.name ? "category-name-error" : undefined}
                />
              </Field>
              <Field
                id="category-slug"
                label="Identificador"
                error={fieldErrors.slug}
                hint="Minúsculas, números y guiones. Se genera automáticamente del nombre."
                required
              >
                <Input
                  id="category-slug"
                  name="slug"
                  value={effectiveNewSlug}
                  onChange={(e) => {
                    setSlugTouched(true);
                    setNewSlug(e.currentTarget.value.toLowerCase());
                  }}
                  maxLength={63}
                  required
                  invalid={Boolean(fieldErrors.slug)}
                  aria-describedby={fieldErrors.slug ? "category-slug-error" : "category-slug-hint"}
                  className="font-mono"
                />
              </Field>
              <div>
                <Button type="submit" loading={pending}>
                  Crear categoría
                </Button>
              </div>
            </fetcher.Form>
          </PanelCard>
        ) : null}

        <div className="flex flex-col gap-3">
          {loaderData.items.length === 0 ? (
            <PanelEmpty
              title="Sin categorías"
              description="Agrupa tus productos por tipo para que el catálogo sea más fácil de recorrer."
            />
          ) : (
            <ul className="flex flex-col gap-3">
              {loaderData.items.map((category, index) => {
                const isFirst = index === 0;
                const isLast = index === loaderData.items.length - 1;
                const editingErrors =
                  actionData?.intent === "update" && actionData.categoryId === category.id
                    ? actionData.fieldErrors ?? {}
                    : {};
                return (
                <li key={category.id}>
                  <PanelCard as="article">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-medium">{category.name}</p>
                        <p className="truncate font-mono text-xs text-text-muted">{category.slug}</p>
                        <p className="mt-1 text-xs text-text-muted">
                          {category.productCount}{" "}
                          {category.productCount === 1 ? "producto" : "productos"}
                        </p>
                      </div>
                      {canEdit ? (
                        <div className="flex items-center gap-1">
                          <fetcher.Form method="post">
                            <input type="hidden" name="intent" value="reorder" />
                            <input type="hidden" name="categoryId" value={category.id} />
                            <input type="hidden" name="direction" value="up" />
                            <Button
                              type="submit"
                              variant="ghost"
                              size="icon"
                              disabled={isFirst}
                              loading={pending && !isFirst}
                              aria-label={`Subir ${category.name}`}
                            >
                              ↑
                            </Button>
                          </fetcher.Form>
                          <fetcher.Form method="post">
                            <input type="hidden" name="intent" value="reorder" />
                            <input type="hidden" name="categoryId" value={category.id} />
                            <input type="hidden" name="direction" value="down" />
                            <Button
                              type="submit"
                              variant="ghost"
                              size="icon"
                              disabled={isLast}
                              loading={pending && !isLast}
                              aria-label={`Bajar ${category.name}`}
                            >
                              ↓
                            </Button>
                          </fetcher.Form>
                          <ConfirmDeleteDialog
                            triggerLabel="Eliminar"
                            title={`Eliminar “${category.name}”`}
                            description={`Eliminar esta categoría deja ${category.productCount} productos sin categoría. No se borran productos.`}
                            confirmLabel="Eliminar categoría"
                            intent="delete"
                            fields={{ categoryId: category.id }}
                            disabled={pending}
                            loading={pending}
                            fetcher={fetcher}
                          />
                        </div>
                      ) : null}
                    </div>

                    {canEdit ? (
                      <details className="mt-3">
                        <summary className="cursor-pointer text-sm font-medium text-primary">
                          Editar nombre o identificador
                        </summary>
                        <fetcher.Form method="post" className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-end">
                          <input type="hidden" name="intent" value="update" />
                          <input type="hidden" name="categoryId" value={category.id} />
                          <Field
                            id={`category-name-${category.id}`}
                            label="Nombre"
                            className="flex-1"
                            error={editingErrors.name}
                          >
                            <Input
                              id={`category-name-${category.id}`}
                              name="name"
                              defaultValue={category.name}
                              maxLength={80}
                              required
                              invalid={Boolean(editingErrors.name)}
                              aria-describedby={
                                editingErrors.name ? `category-name-${category.id}-error` : undefined
                              }
                            />
                          </Field>
                          <Field
                            id={`category-slug-${category.id}`}
                            label="Identificador"
                            className="flex-1"
                            error={editingErrors.slug}
                          >
                            <Input
                              id={`category-slug-${category.id}`}
                              name="slug"
                              defaultValue={category.slug}
                              maxLength={63}
                              required
                              invalid={Boolean(editingErrors.slug)}
                              aria-describedby={
                                editingErrors.slug ? `category-slug-${category.id}-error` : undefined
                              }
                              className="font-mono"
                            />
                          </Field>
                          <div>
                            <Button type="submit" variant="secondary" size="sm" loading={pending}>
                              Guardar
                            </Button>
                          </div>
                        </fetcher.Form>
                      </details>
                    ) : null}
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
