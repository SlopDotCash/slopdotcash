import type { ComponentProps, ReactNode } from "react";
import { ImageUp, X } from "lucide-react";
import { cn, holdsControl } from "../lib/cn.ts";
import { controlState } from "../lib/control.ts";
import { Button, buttonVariants } from "./Button.tsx";
import { StatusIcon } from "./Status.tsx";

export type FileFieldProps = Omit<ComponentProps<"input">, "type" | "children" | "value" | "defaultValue" | "onChange"> & {
  /** Called with the files a person chose. */
  onFiles: (files: File[]) => void;
  /** The chosen file's name; leave out while none is chosen. */
  file?: string;
  /** A picture of the chosen file, such as an `img` the caller made from it. */
  preview?: ReactNode;
  /** Called by the remove action, which is offered while a file is chosen. */
  onRemove?: () => void;
  /** The text of the picker. */
  chooseLabel?: string;
  /** The picker's mark before its text; an image by default. */
  icon?: ReactNode;
  /** The accessible name of the remove action, and its visible text when `removeVisible`. */
  removeLabel?: string;
  /** Shows the remove action as an outlined button with its label, rather than an icon alone. */
  removeVisible?: boolean;
  /** Shows a spinner and refuses another choice while the file is sent; the picker keeps its focus. */
  loading?: boolean;
  /** Marks the file as refused, visibly and through `aria-invalid`. */
  invalid?: boolean;
};

/**
 * A file picker with the chosen file's preview and a remove action. Name it with a `Field`, a `Label` or `aria-label`.
 */
export function FileField({ onFiles, file, preview, onRemove, chooseLabel = "Choose file", icon = <ImageUp aria-hidden className="size-4" />, removeLabel = "Remove", removeVisible = false, loading = false, invalid = false, disabled = false, className, ...props }: FileFieldProps) {
  const shownChooseLabel = typeof chooseLabel === "string" && chooseLabel.trim() ? chooseLabel.trim() : "Choose file";
  const shownRemoveLabel = typeof removeLabel === "string" && removeLabel.trim() ? removeLabel.trim() : "Remove";
  const shownFile = typeof file === "string" && file.trim() ? file.trim() : undefined;
  return (
    <div className={cn("flex flex-wrap items-center gap-4", className)}>
      {preview ? <div className="size-16 shrink-0 overflow-hidden rounded-md border border-border bg-muted *:size-full *:object-cover">{preview}</div> : null}
      <label
        className={cn(buttonVariants({ variant: "outline" }), holdsControl, "cursor-pointer has-aria-invalid:border-destructive")}
      >
        <input
          type="file"
          className="sr-only"
          onChange={(event) => {
            onFiles([...(event.target.files ?? [])]);
            event.target.value = "";
          }}
          {...props}
          aria-invalid={invalid || undefined}
          {...controlState(disabled, loading)}
        />
        {loading ? <StatusIcon icon="Spinner" /> : icon}
        {shownChooseLabel}
      </label>
      <span role="status" className="min-w-0 text-sm break-all text-foreground">
        {shownFile}
      </span>
      {shownFile && onRemove ? (
        <Button
          variant={removeVisible ? "outline" : "ghost"}
          size={removeVisible ? "md" : "icon"}
          aria-label={removeVisible ? undefined : shownRemoveLabel}
          disabled={disabled || loading}
          onClick={onRemove}
        >
          <X aria-hidden className="size-4" />
          {removeVisible ? shownRemoveLabel : null}
        </Button>
      ) : null}
    </div>
  );
}
