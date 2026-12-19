import type { ComponentProps } from "react";
import { cn, focusRing, inactive } from "../lib/cn.ts";

export type InputProps = Omit<ComponentProps<"input">, "children"> & {
  /** Marks the value as refused, visibly and through `aria-invalid`. */
  invalid?: boolean;
};

/** The look a text field shares with `Textarea` and `Select`: an `input` outline (3:1) that turns destructive when invalid. */
export const fieldClass = cn(
  focusRing,
  inactive,
  "w-full rounded-md border border-input bg-background px-4 text-base font-medium text-foreground placeholder:text-muted-foreground aria-invalid:border-destructive aria-invalid:focus-visible:ring-destructive motion-safe:transition-colors motion-safe:duration-fast motion-safe:ease-standard",
);

/**
 * A single-line text field. Name it with a `Field`, a `Label` or `aria-label`.
 */
export function Input({ invalid = false, className, "aria-invalid": ariaInvalid, "aria-label": ariaLabel, ...props }: InputProps) {
  return (
    <input
      {...props}
      aria-invalid={invalid ? true : ariaInvalid}
      aria-label={ariaLabel?.trim() ? ariaLabel.trim() : undefined}
      className={cn(fieldClass, "h-13", className)}
    />
  );
}
