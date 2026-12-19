import type { ComponentProps } from "react";
import * as ToggleGroupPrimitive from "@radix-ui/react-toggle-group";
import { cn, focusRing, inactive, target } from "../lib/cn.ts";
import { controlState } from "../lib/control.ts";

/** One segment of a `SegmentedControl`. */
export interface Segment {
  value: string;
  label: string;
}

export type SegmentedControlProps = Omit<ComponentProps<typeof ToggleGroupPrimitive.Root>, "type" | "value" | "defaultValue" | "onValueChange" | "children"> & {
  options: Segment[];
  /** The chosen segment's `value`. */
  value: string;
  /** Called with a segment chosen in place of the current one; choosing the current one again calls nothing. */
  onValueChange: (value: string) => void;
  /** The name of what the segments choose, such as "Period". */
  "aria-label": string;
};

/**
 * One of a few views of the same content, such as a period: exactly one is always chosen.
 */
export function SegmentedControl({ options, value, onValueChange, disabled = false, className, ...props }: SegmentedControlProps) {
  // Radix reads "" as "nothing chosen", so an empty-valued segment travels under a sentinel no option uses.
  const hasEmpty = options.some((option) => option.value === "");
  let sentinel = "\u0000empty-segment";
  while (options.some((option) => option.value === sentinel)) sentinel += "\u0000";
  const shown = (optionValue: string) => (hasEmpty && optionValue === "" ? sentinel : optionValue);
  return (
    <ToggleGroupPrimitive.Root
      type="single"
      value={shown(value)}
      onValueChange={(next) => {
        if (hasEmpty && next === sentinel) onValueChange("");
        else if (next) onValueChange(next);
      }}
      className={cn("inline-flex max-w-full flex-wrap gap-1 rounded-md border border-input bg-background p-1", className)}
      {...props}
      {...controlState(disabled)}
    >
      {options.map((option) => (
        <ToggleGroupPrimitive.Item
          key={option.value}
          value={shown(option.value)}
          className={cn(
            focusRing,
            inactive,
            target,
            "h-10 rounded-sm px-3 text-sm text-muted-foreground transition-colors duration-fast ease-standard hover:text-foreground data-[state=on]:bg-secondary data-[state=on]:font-semibold data-[state=on]:text-secondary-foreground motion-reduce:transition-none",
          )}
        >
          {option.label}
        </ToggleGroupPrimitive.Item>
      ))}
    </ToggleGroupPrimitive.Root>
  );
}
