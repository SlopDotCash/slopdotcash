import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "../lib/cn.ts";
import { StatusIcon, type StatusIconProps } from "./Status.tsx";

const spinnerVariants = cva("", {
  variants: { size: { sm: "size-4", md: "size-6", lg: "size-8" } },
  defaultVariants: { size: "md" },
});

export type SpinnerProps = Omit<StatusIconProps, "icon"> &
  VariantProps<typeof spinnerVariants> & {
    /** What is loading, for assistive technology. */
    label?: string;
  };

/** The status icon's spinner on its own, named, for work whose length is unknown; it stands still under reduced motion. */
export function Spinner({ size, label = "Loading", className, "aria-label": ariaLabel, ...props }: SpinnerProps) {
  const shownLabel = ariaLabel?.trim() ? ariaLabel.trim() : label.trim() ? label.trim() : "Loading";
  const recordedSize = typeof size === "string" ? size.trim().toLowerCase() : "";
  const shownSize = (["sm", "md", "lg"] as const).find((name) => name === recordedSize) ?? "md";
  return <StatusIcon icon="Spinner" role="status" aria-label={shownLabel} className={cn(spinnerVariants({ size: shownSize }), className)} {...props} />;
}
