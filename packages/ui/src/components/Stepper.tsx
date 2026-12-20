import type { ComponentProps } from "react";
import { cn } from "../lib/cn.ts";
import { StatusIcon } from "./Status.tsx";

export type StepperProps = Omit<ComponentProps<"ol">, "children"> & {
  /** The steps' names, in order. */
  steps: string[];
  /** The index of the step in progress: those before it are done. Leave it out to show the steps as a lifecycle. */
  current?: number;
  /** The word that marks a step done, for assistive technology. */
  doneLabel?: string;
};

/** Ordered steps, such as setup's or a payment's lifecycle, with the one in progress marked. */
export function Stepper({ steps, current, doneLabel = "Done", className, ...props }: StepperProps) {
  const shownCurrent = current !== undefined && Number.isInteger(current) ? Math.min(Math.max(current, 0), steps.length) : undefined;
  const shownDoneLabel = doneLabel.trim() ? doneLabel : "Done";
  return (
    <ol className={cn("flex flex-wrap items-center gap-x-4 gap-y-2 text-sm", className)} {...props}>
      {steps.map((name, index) => {
        const done = shownCurrent !== undefined && index < shownCurrent;
        const now = index === shownCurrent;
        return (
          <li key={`${name}-${index}`} aria-current={now ? "step" : undefined} className={cn("flex items-center gap-2 motion-safe:transition-colors motion-safe:duration-fast motion-safe:ease-standard", now ? "font-medium text-foreground" : "text-muted-foreground")}>
            <span className={cn("flex size-6 shrink-0 items-center justify-center rounded-full border font-mono text-xs tabular-nums motion-safe:transition-colors motion-safe:duration-fast motion-safe:ease-standard", now ? "border-primary bg-primary text-primary-foreground" : "border-input")}>
              {done ? <StatusIcon icon="Check" role="img" aria-label={shownDoneLabel} className="size-3.5" /> : index + 1}
            </span>
            {name.trim() ? name : `Step ${index + 1}`}
          </li>
        );
      })}
    </ol>
  );
}
