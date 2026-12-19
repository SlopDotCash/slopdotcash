import type { ComponentProps, ReactNode } from "react";
import { ArrowRight } from "lucide-react";
import { cn } from "../lib/cn.ts";
import { exactValue } from "../lib/exact.ts";

export interface CompareChangeRow {
  /** What changes. */
  label: string;
  /** The value now, already formatted. */
  current: ReactNode;
  /** The value proposed, already formatted. */
  proposed: ReactNode;
  /** An exact amount, address or hash: monospaced, and scrolled rather than cut short. */
  exact?: boolean;
}

export type CompareChangeProps = Omit<ComponentProps<"dl">, "children"> & {
  /** One row per value that changes. */
  changes: CompareChangeRow[];
  currentLabel?: string;
  proposedLabel?: string;
};

/** What a change replaces: each value now beside the value proposed. */
export function CompareChange({ changes, currentLabel = "Current", proposedLabel = "Proposed", className, ...props }: CompareChangeProps) {
  const value = (exact: boolean | undefined) => (exact ? { tabIndex: 0, className: exactValue } : { className: "min-w-0 wrap-anywhere" });
  const shownCurrentLabel = typeof currentLabel === "string" && currentLabel.trim() ? currentLabel.trim() : "Current";
  const shownProposedLabel = typeof proposedLabel === "string" && proposedLabel.trim() ? proposedLabel.trim() : "Proposed";
  const shown = (entry: ReactNode) => (typeof entry === "string" ? entry.trim() || "—" : entry);
  const rows = changes.map(({ label, current, proposed, exact }) => ({
    label: typeof label === "string" && label.trim() ? label.trim() : "Value",
    current: shown(current),
    proposed: shown(proposed),
    exact,
  }));
  return (
    <dl className={cn("grid grid-cols-1 gap-x-4 gap-y-3 text-sm sm:grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)] sm:items-baseline sm:gap-y-2", className)} {...props}>
      {rows.map(({ label, current, proposed, exact }, index) => (
        <div key={`${index}:${label}`} className="flex flex-col gap-1 border-b border-border pb-2 last:border-0 last:pb-0 sm:col-span-3 sm:grid sm:grid-cols-subgrid sm:items-baseline sm:border-0 sm:pb-0">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="flex min-w-0 text-muted-foreground">
            <span {...value(exact)}>
              <span className="sr-only">{shownCurrentLabel}: </span>
              {current}
            </span>
          </dd>
          <dd className="flex min-w-0 items-center gap-2 font-medium text-foreground sm:gap-3">
            <ArrowRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            <span {...value(exact)}>
              <span className="sr-only">{shownProposedLabel}: </span>
              {proposed}
            </span>
          </dd>
        </div>
      ))}
    </dl>
  );
}
