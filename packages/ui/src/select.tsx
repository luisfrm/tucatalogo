import * as SelectPrimitive from "@radix-ui/react-select";
import { cva, type VariantProps } from "class-variance-authority";
import { useEffect, useState, type ComponentPropsWithoutRef } from "react";

import { cn } from "./cn";

const EMPTY_VALUE_SENTINEL = "__empty__";

/**
 * Styling variants for the Select trigger using semantic theme tokens.
 */
export const selectTriggerVariants = cva(
  [
    "flex w-full cursor-pointer items-center justify-between gap-2 text-left",
    "rounded-[var(--radius-md)]",
    "border-[length:var(--border-width)] border-[var(--color-border-strong)]",
    "bg-[var(--color-surface)] text-[var(--color-text)]",
    "data-[placeholder]:text-[var(--color-text-muted)]",
    "transition-[border-color,box-shadow] duration-150 ease-out",
    "hover:border-[var(--color-text-muted)]",
    "focus-visible:border-[var(--color-ring)] focus-visible:outline-none",
    "focus-visible:ring-2 focus-visible:ring-[var(--color-ring)]",
    "disabled:cursor-not-allowed disabled:bg-[var(--color-surface-2)] disabled:opacity-60",
    "aria-[invalid=true]:border-[var(--color-danger)]",
    "aria-[invalid=true]:focus-visible:border-[var(--color-danger)]",
    "aria-[invalid=true]:focus-visible:ring-[var(--color-danger)]",
    "[&>span]:line-clamp-1",
  ].join(" "),
  {
    variants: {
      size: {
        // 16px font size on mobile avoids iOS Safari auto-zoom on focus.
        sm: "h-11 px-3 text-base sm:h-9 sm:text-sm",
        md: "h-11 px-3 text-base sm:h-10 sm:text-sm",
        lg: "h-12 px-4 text-base",
      },
    },
    defaultVariants: {
      size: "md",
    },
  },
);

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps
  extends Omit<
      ComponentPropsWithoutRef<typeof SelectPrimitive.Trigger>,
      "size" | "value" | "defaultValue" | "onChange"
    >,
    VariantProps<typeof selectTriggerVariants> {
  /** Selectable options rendered inside the dropdown listbox. */
  items: readonly SelectOption[];
  /** Form field name; emits a hidden input so `FormData` receives exact values (including `""`). */
  name?: string;
  /** Controlled selected value. */
  value?: string;
  /** Uncontrolled initial selected value. */
  defaultValue?: string;
  /** Placeholder shown when no option is selected. */
  placeholder?: string;
  /** Marks the field as required. */
  required?: boolean;
  /** Marks the trigger as invalid (`aria-invalid` + danger styling). */
  invalid?: boolean;
  /** Callback fired when the selected value changes. */
  onValueChange?: (value: string) => void;
  /** Optional classes for the dropdown content container. */
  contentClassName?: string;
}

/**
 * Single-import accessible Select built on `@radix-ui/react-select` + semantic tokens.
 * Radix subcomponents stay encapsulated so consumers only pass `items` and props.
 */
export function Select({
  items,
  name,
  value: controlledValue,
  defaultValue,
  placeholder,
  required,
  disabled,
  invalid = false,
  size,
  className,
  contentClassName,
  onValueChange,
  ...triggerProps
}: SelectProps) {
  const isControlled = controlledValue !== undefined;
  const [uncontrolledValue, setUncontrolledValue] = useState(defaultValue ?? "");

  useEffect(() => {
    if (!isControlled && defaultValue !== undefined) {
      setUncontrolledValue(defaultValue);
    }
  }, [isControlled, defaultValue]);

  const currentValue = isControlled ? controlledValue : uncontrolledValue;
  const hasEmptyOption = items.some((item) => item.value === "");

  // Radix forbids `<Item value="">`; map empty string to a sentinel when an empty option exists,
  // or `undefined` to display the placeholder when no empty option is present.
  const radixValue =
    currentValue === ""
      ? hasEmptyOption
        ? EMPTY_VALUE_SENTINEL
        : undefined
      : currentValue;

  function handleValueChange(nextRaw: string) {
    const next = nextRaw === EMPTY_VALUE_SENTINEL ? "" : nextRaw;
    if (!isControlled) {
      setUncontrolledValue(next);
    }
    onValueChange?.(next);
  }

  return (
    <>
      {name ? <input type="hidden" name={name} value={currentValue} /> : null}
      <SelectPrimitive.Root
        value={radixValue}
        onValueChange={handleValueChange}
        disabled={disabled}
        required={required}
      >
        <SelectPrimitive.Trigger
          aria-invalid={invalid || undefined}
          className={cn(selectTriggerVariants({ size }), className)}
          {...triggerProps}
        >
          <SelectPrimitive.Value placeholder={placeholder} />
          <SelectPrimitive.Icon asChild>
            <svg
              aria-hidden="true"
              className="size-4 shrink-0 text-[var(--color-text-muted)]"
              fill="none"
              focusable="false"
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2"
              viewBox="0 0 24 24"
            >
              <path d="m6 9 6 6 6-6" />
            </svg>
          </SelectPrimitive.Icon>
        </SelectPrimitive.Trigger>

        <SelectPrimitive.Portal>
          <SelectPrimitive.Content
            position="popper"
            sideOffset={4}
            className={cn(
              "relative z-50 max-h-72 min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-[var(--radius-md)]",
              "border-[length:var(--border-width)] border-[var(--color-border)]",
              "bg-[var(--color-surface)] text-[var(--color-text)] shadow-[var(--shadow-lg)]",
              contentClassName,
            )}
          >
            <SelectPrimitive.ScrollUpButton className="flex cursor-default items-center justify-center py-1 text-[var(--color-text-muted)]">
              <svg
                aria-hidden="true"
                className="size-4"
                fill="none"
                focusable="false"
                stroke="currentColor"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                viewBox="0 0 24 24"
              >
                <path d="m18 15-6-6-6 6" />
              </svg>
            </SelectPrimitive.ScrollUpButton>

            <SelectPrimitive.Viewport className="w-full min-w-[var(--radix-select-trigger-width)] p-1">
              {items.map((item) => (
                <SelectPrimitive.Item
                  key={item.value || EMPTY_VALUE_SENTINEL}
                  value={item.value === "" ? EMPTY_VALUE_SENTINEL : item.value}
                  disabled={item.disabled}
                  className={cn(
                    "relative flex min-h-10 w-full cursor-pointer select-none items-center rounded-[var(--radius-sm)] py-2 pr-8 pl-2.5 text-sm outline-none transition-colors sm:min-h-9 sm:py-1.5",
                    "data-[highlighted]:bg-[var(--color-surface-2)] data-[highlighted]:text-[var(--color-text)]",
                    "data-[state=checked]:font-medium",
                    "data-[disabled]:pointer-events-none data-[disabled]:opacity-50",
                  )}
                >
                  <SelectPrimitive.ItemText>{item.label}</SelectPrimitive.ItemText>
                  <span className="absolute right-2.5 flex size-4 items-center justify-center text-[var(--color-primary)]">
                    <SelectPrimitive.ItemIndicator>
                      <svg
                        aria-hidden="true"
                        className="size-4"
                        fill="none"
                        focusable="false"
                        stroke="currentColor"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth="2.2"
                        viewBox="0 0 24 24"
                      >
                        <path d="M20 6 9 17l-5-5" />
                      </svg>
                    </SelectPrimitive.ItemIndicator>
                  </span>
                </SelectPrimitive.Item>
              ))}
            </SelectPrimitive.Viewport>

            <SelectPrimitive.ScrollDownButton className="flex cursor-default items-center justify-center py-1 text-[var(--color-text-muted)]">
              <svg
                aria-hidden="true"
                className="size-4"
                fill="none"
                focusable="false"
                stroke="currentColor"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                viewBox="0 0 24 24"
              >
                <path d="m6 9 6 6 6-6" />
              </svg>
            </SelectPrimitive.ScrollDownButton>
          </SelectPrimitive.Content>
        </SelectPrimitive.Portal>
      </SelectPrimitive.Root>
    </>
  );
}
