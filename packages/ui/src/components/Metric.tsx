import type { ComponentProps, ReactNode } from "react";
import type { Tone } from "../../gen/designSystem.ts";
import { cn } from "../lib/cn.ts";
import { tones } from "../lib/tone.ts";

export type MetricProps = Omit<ComponentProps<"div">, "children"> & {
  /** What the value counts. */
  label: string;
  /** The value, already formatted. */
  value: ReactNode;
  /** The tone of a value that is a state; it colors the icon, which says the same thing. */
  tone?: Tone;
  /** A picture of what the value counts; decorative. */
  icon?: ReactNode;
  /** One fact under the value. */
  detail?: ReactNode;
};
export type MetricGridProps = ComponentProps<"dl">;

/**
 * A number that matters, large, with what it counts. Place it in a `MetricGrid`.
 * @design design.md#design-system
 */
export function Metric({ label, value, tone = "Neutral", icon, detail, className, ...props }: MetricProps) {
  const shownLabel = label.trim() ? label.trim() : "Metric";
  const recordedTone = typeof tone === "string" ? tone.trim().toLowerCase() : "";
  const shownTone = (Object.keys(tones) as Array<keyof typeof tones>).find((name) => name.toLowerCase() === recordedTone) ?? "Neutral";
  const shownValue = typeof value === "string" ? (value.trim() ? value.trim() : "—") : value;
  const shownDetail = typeof detail === "string" ? (detail.trim() ? detail.trim() : undefined) : detail;
  return (
    <div className={cn("flex min-w-0 flex-col gap-2 rounded-xl border border-border bg-card p-4", className)} {...props}>
      <dt className="text-xs leading-summary font-bold text-muted-foreground">{shownLabel}</dt>
      <dd className="flex items-center gap-2 font-mono text-lg leading-snug font-bold wrap-anywhere tabular-nums lg:text-metric">
        {icon ? <span aria-hidden className={cn("[&_svg]:size-5", tones[shownTone].text)}>{icon}</span> : null}
        {shownValue}
      </dd>
      {shownDetail || shownDetail === 0 ? <dd className="text-xs text-muted-foreground">{shownDetail}</dd> : null}
    </div>
  );
}

/** A row of `Metric`s that wraps on a narrow screen. */
export function MetricGrid({ className, ...props }: MetricGridProps) {
  return <dl className={cn("grid grid-cols-[repeat(auto-fit,minmax(min(100%,10rem),1fr))] gap-3", className)} {...props} />;
}
