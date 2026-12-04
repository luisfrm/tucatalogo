import {
  Input,
  PasswordInput,
  Select,
  cn,
  inputVariants,
} from "@tucatalogo/ui";
import type { SelectOption, SelectProps } from "@tucatalogo/ui";
import type {
  InputHTMLAttributes,
  ReactNode,
  TextareaHTMLAttributes,
} from "react";

/**
 * Campos accesibles del console (PLAN §16): label asociada, error con
 * `role="alert"`, ayuda con `aria-describedby` e inválido con `aria-invalid`.
 */

interface FieldShellProps {
  id: string;
  label: string;
  error?: string;
  hint?: string;
  children: ReactNode;
}

function describedBy(id: string, hint?: string, error?: string): string | undefined {
  const ids = [hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter(Boolean);
  return ids.length > 0 ? ids.join(" ") : undefined;
}

export function FieldShell({ id, label, error, hint, children }: FieldShellProps) {
  return (
    <div className="grid gap-1.5">
      <label
        htmlFor={id}
        className="text-[11px] font-semibold uppercase tracking-[0.08em] text-text-muted"
      >
        {label}
      </label>
      {children}
      {hint && !error ? (
        <p id={`${id}-hint`} className="text-xs text-text-muted">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-xs font-medium text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export interface TextFieldProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "size"> {
  id: string;
  label: string;
  error?: string;
  hint?: string;
}

export function TextField({ id, label, error, hint, type, ...props }: TextFieldProps) {
  const invalid = Boolean(error);
  const described = describedBy(id, hint, error);

  return (
    <FieldShell id={id} label={label} error={error} hint={hint}>
      {type === "password" ? (
        <PasswordInput
          id={id}
          invalid={invalid}
          aria-describedby={described}
          {...props}
        />
      ) : (
        <Input
          id={id}
          type={type}
          invalid={invalid}
          aria-describedby={described}
          {...props}
        />
      )}
    </FieldShell>
  );
}

export interface TextAreaFieldProps
  extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  id: string;
  label: string;
  error?: string;
  hint?: string;
}

export function TextAreaField({
  id,
  label,
  error,
  hint,
  className,
  ...props
}: TextAreaFieldProps) {
  return (
    <FieldShell id={id} label={label} error={error} hint={hint}>
      <textarea
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, hint, error)}
        className={cn(inputVariants({ size: "md" }), "min-h-24 py-2", className)}
        {...props}
      />
    </FieldShell>
  );
}

export interface SelectFieldProps extends Omit<SelectProps, "invalid" | "id" | "items"> {
  id: string;
  label: string;
  error?: string;
  hint?: string;
  options: SelectOption[];
}

export function SelectField({
  id,
  label,
  error,
  hint,
  options,
  ...props
}: SelectFieldProps) {
  return (
    <FieldShell id={id} label={label} error={error} hint={hint}>
      <Select
        id={id}
        items={options}
        invalid={Boolean(error)}
        aria-describedby={describedBy(id, hint, error)}
        {...props}
      />
    </FieldShell>
  );
}
