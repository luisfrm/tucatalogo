import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@tucatalogo/ui";
import { useEffect, useState, type ReactNode } from "react";
import { Form, useNavigation } from "react-router";

export interface DialogResult {
  ok: boolean;
  intent: string;
}

/**
 * Diálogo de confirmación de una acción destructiva (PLAN §11.2).
 *
 * Usa `Dialog` de `@tucatalogo/ui` (focus trap, Escape y devolución del foco
 * gratis sobre Radix) y un `<Form method="post">` same-origin. El action vuelve
 * a validar en servidor; aquí solo se pide el motivo o el slug exacto. Se cierra
 * solo cuando el action responde `ok`.
 */
export function ConfirmDialog({
  intent,
  triggerLabel,
  title,
  description,
  submitLabel,
  variant = "danger",
  children,
  result,
}: {
  intent: string;
  triggerLabel: string;
  title: string;
  description: string;
  submitLabel: string;
  variant?: "danger" | "primary";
  children?: ReactNode;
  result?: DialogResult | null;
}) {
  const [open, setOpen] = useState(false);
  const navigation = useNavigation();
  const busy =
    navigation.state === "submitting" && navigation.formData?.get("intent") === intent;

  useEffect(() => {
    if (result?.ok && result.intent === intent) setOpen(false);
  }, [result, intent]);

  const titleId = `dialog-${intent}-title`;
  const descriptionId = `dialog-${intent}-description`;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {/*
        El disparador es neutro (secundario): en la barra lateral conviven dos
        acciones destructivas y no deben competir como CTA. El tono `danger`
        aparece donde importa, en el botón que confirma dentro del diálogo.
      */}
      <DialogTrigger asChild>
        <Button variant="secondary" size="sm">
          {triggerLabel}
        </Button>
      </DialogTrigger>

      <DialogContent aria-labelledby={titleId} aria-describedby={descriptionId}>
        <Form method="post" className="grid gap-4">
          <input type="hidden" name="intent" value={intent} />
          <DialogHeader>
            <DialogTitle id={titleId}>{title}</DialogTitle>
            <DialogDescription id={descriptionId}>{description}</DialogDescription>
          </DialogHeader>

          {children}

          <DialogFooter>
            <DialogClose asChild>
              <Button variant="ghost" size="sm" disabled={busy}>
                Cancelar
              </Button>
            </DialogClose>
            <Button type="submit" variant={variant} size="sm" loading={busy}>
              {submitLabel}
            </Button>
          </DialogFooter>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
