import { IconCloudUpload } from "@tabler/icons-react";
import { cn } from "@tucatalogo/ui";
import { forwardRef, useRef, useState, type DragEvent } from "react";

export const IMAGE_DROPZONE_ACCEPT = "image/jpeg,image/png,image/webp";

/**
 * Caja de subida con borde discontinuo (#104): un `<label>` asociado a un
 * input file `sr-only` (enfocable y operable con teclado) que además acepta
 * arrastrar y soltar. No sube nada por sí misma: entrega los `File` elegidos
 * o soltados a `onFiles` y el consumidor decide (cola directa en la ficha,
 * staging en el alta).
 */
export const ImageDropzone = forwardRef<
  HTMLInputElement,
  {
    id: string;
    title: string;
    hint: string;
    onFiles: (files: File[]) => void;
    disabled?: boolean;
    busy?: boolean;
    multiple?: boolean;
    className?: string;
  }
>(function ImageDropzone(
  { id, title, hint, onFiles, disabled = false, busy = false, multiple = true, className },
  ref,
) {
  const [dragging, setDragging] = useState(false);
  // Contador de dragenter/dragleave: los hijos disparan eventos propios y un
  // booleano parpadearía al cruzar el icono o los textos.
  const depth = useRef(0);

  function handleDragEnter(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    if (disabled) return;
    depth.current += 1;
    setDragging(true);
  }

  function handleDragOver(event: DragEvent<HTMLLabelElement>) {
    // Sin preventDefault el navegador abriría el archivo en la pestaña.
    event.preventDefault();
    event.dataTransfer.dropEffect = disabled ? "none" : "copy";
  }

  function handleDragLeave(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    depth.current = Math.max(0, depth.current - 1);
    if (depth.current === 0) setDragging(false);
  }

  function handleDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    depth.current = 0;
    setDragging(false);
    if (disabled) return;
    const files = Array.from(event.dataTransfer.files ?? []);
    if (files.length > 0) onFiles(multiple ? files : files.slice(0, 1));
  }

  return (
    <label
      htmlFor={id}
      data-dragging={dragging || undefined}
      aria-disabled={disabled || undefined}
      aria-busy={busy || undefined}
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={cn(
        "flex min-h-36 w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-[var(--radius-lg)] border-2 border-dashed border-border-strong bg-surface px-4 py-6 text-center transition-colors motion-reduce:transition-none",
        "hover:border-[var(--color-primary)] hover:bg-surface-2",
        "has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[var(--color-ring)] has-[:focus-visible]:ring-offset-2 has-[:focus-visible]:ring-offset-[var(--color-bg)]",
        "data-[dragging]:border-[var(--color-primary)] data-[dragging]:bg-[var(--color-primary-subtle)]",
        "aria-disabled:cursor-not-allowed aria-disabled:opacity-60 aria-disabled:hover:border-border-strong aria-disabled:hover:bg-surface",
        className,
      )}
    >
      <input
        ref={ref}
        id={id}
        type="file"
        accept={IMAGE_DROPZONE_ACCEPT}
        multiple={multiple}
        disabled={disabled}
        aria-describedby={`${id}-hint`}
        onChange={(event) => {
          const files = Array.from(event.currentTarget.files ?? []);
          if (files.length > 0) onFiles(files);
        }}
        className="sr-only"
      />
      <span className="inline-flex size-11 items-center justify-center rounded-full bg-surface-2 text-text-muted">
        <IconCloudUpload aria-hidden="true" focusable="false" className="size-6" />
      </span>
      <span className="text-sm font-medium text-text">{title}</span>
      <span id={`${id}-hint`} className="max-w-sm text-xs text-text-muted">
        {hint}
      </span>
    </label>
  );
});
