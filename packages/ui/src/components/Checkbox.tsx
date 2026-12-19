import type { ComponentProps } from "react";
import * as CheckboxPrimitive from "@radix-ui/react-checkbox";
import { Check } from "lucide-react";
import { cn, focusRing, inactive, target } from "../lib/cn.ts";

export type CheckboxProps = Omit<ComponentProps<typeof CheckboxPrimitive.Root>, "children"> & {
  /** Marks the choice as refused, visibly and through `aria-invalid`. */
  invalid?: boolean;
};

/** A yes-or-no choice. Name it with a `Label` or `aria-label`. */
export function Checkbox({ invalid = false, className, "aria-invalid": ariaInvalid, "aria-label": ariaLabel, ...props }: CheckboxProps) {
  return (
    <CheckboxPrimitive.Root
      {...props}
      aria-invalid={invalid ? true : ariaInvalid}
      aria-label={ariaLabel?.trim() ? ariaLabel.trim() : undefined}
      className={cn(
        focusRing,
        inactive,
        target,
        "peer inline-flex size-5 shrink-0 items-center justify-center rounded-sm border border-input bg-background aria-invalid:border-destructive data-[state=checked]:border-primary data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground motion-safe:transition-colors motion-safe:duration-fast motion-safe:ease-standard",
        className,
      )}
    >
      <CheckboxPrimitive.Indicator>
        <Check aria-hidden className="size-3.5" strokeWidth={2.5} />
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );
}
