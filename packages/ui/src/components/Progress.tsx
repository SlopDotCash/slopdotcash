import type { ComponentProps } from "react";
import * as ProgressPrimitive from "@radix-ui/react-progress";
import { cn } from "../lib/cn.ts";

export type ProgressProps = Omit<ComponentProps<typeof ProgressPrimitive.Root>, "children"> & {
  /** How much is done, from 0 to `max`; leave out while the amount is unknown. */
  value?: number | null;
  /** The value that means done. */
  max?: number;
};

/** A bar for work whose length is known. Name it with `aria-label`. */
export function Progress({ value, max = 100, className, "aria-label": ariaLabel, ...props }: ProgressProps) {
  const shownMax = Number.isFinite(max) && max > 0 ? max : 100;
  const done = value == null || Number.isNaN(value) ? null : Math.min(Math.max(value, 0), shownMax);
  const shownLabel = ariaLabel?.trim() ? ariaLabel.trim() : "Progress";
  return (
    <ProgressPrimitive.Root value={done} max={shownMax} aria-label={shownLabel} className={cn("h-2 w-full overflow-hidden rounded-lg bg-secondary", className)} {...props}>
      <ProgressPrimitive.Indicator
        className={cn("size-full origin-left bg-primary motion-safe:transition-transform motion-safe:duration-base motion-safe:ease-standard", done === null && "motion-safe:animate-pulse")}
        style={done === null ? undefined : { transform: `scaleX(${done / shownMax})` }}
      />
    </ProgressPrimitive.Root>
  );
}
