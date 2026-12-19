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
  const shownDoneLabel = typeof doneLabel === "string" && doneLabel.trim() ? doneLabel.trim() : "Done";
  const shownSteps = steps.map((name, index) => (typeof name === "string" && name.trim() ? name.trim() : `Step ${index + 1}`));
  const position = typeof current === "number" && Number.isFinite(current) ? Math.trunc(current) : undefined;
  const shownCurrent = position !== undefined && position >= 0 ? Math.min(position, shownSteps.length) : undefined;
  return (
    <ol className={cn("flex flex-wrap items-center gap-x-4 gap-y-2 text-sm", className)} {...props}>
      {shownSteps.map((name, index) => {
        const done = shownCurrent !== undefined && index < shownCurrent;
        const now = index === shownCurrent;
        return (
          <li key={`${index}:${name}`} aria-current={now ? "step" : undefined} className={cn("flex items-center gap-2 motion-safe:transition-colors motion-safe:duration-fast motion-safe:ease-standard", now ? "font-medium text-foreground" : "text-muted-foreground")}>
            <span className={cn("flex size-6 shrink-0 items-center justify-center rounded-full border font-mono text-xs tabular-nums motion-safe:transition-colors motion-safe:duration-fast motion-safe:ease-standard", now ? "border-primary bg-primary text-primary-foreground" : "border-input")}>
              {done ? <StatusIcon icon="Check" role="img" aria-label={shownDoneLabel} className="size-3.5" /> : index + 1}
            </span>
            {name}
          </li>
        );
      })}
    </ol>
  );
}
