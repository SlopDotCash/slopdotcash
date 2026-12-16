import type { ComponentProps, ReactNode } from "react";
import { cn } from "../lib/cn.ts";

export type SkeletonShape = "line" | "lines" | "list" | "table" | "cards" | "metrics" | "form";

export type SkeletonProps = Omit<ComponentProps<"span">, "children"> & {
  /** The shape of the content still loading: one line sized by `className`, or lines, list rows, table rows, cards, metrics or form fields. */
  shape?: SkeletonShape;
  /** How many lines, rows, cards, metrics or fields the shape repeats. */
  count?: number;
  /** What is loading, read to assistive technology only; without it the placeholder is hidden from it. */
  label?: string;
};

const bar = "block rounded-md bg-muted-foreground/22 motion-safe:animate-pulse";

const Bar = ({ className }: { className?: string }) => <span aria-hidden className={cn("h-4 w-full", bar, className)} />;

const shapes: Record<Exclude<SkeletonShape, "line">, { count: number; className: string; item: (index: number, count: number) => ReactNode }> = {
  lines: { count: 3, className: "flex flex-col gap-2", item: (index, count) => <Bar key={index} className={index === count - 1 && count > 1 ? "w-2/3" : undefined} /> },
  list: {
    count: 3,
    className: "flex flex-col",
    item: (index) => (
      <span key={index} className="flex items-center gap-3 border-b border-border py-3 last:border-0">
        <Bar className="size-9 shrink-0 rounded-full" />
        <span className="flex flex-1 flex-col gap-1.5">
          <Bar className="w-2/3" />
          <Bar className="h-3 w-1/3" />
        </span>
        <Bar className="w-16 shrink-0" />
      </span>
    ),
  },
  table: {
    count: 5,
    className: "flex flex-col border-y border-border",
    item: (index) => (
      <span key={index} className="flex gap-5 border-b border-border px-2.5 py-3.75 last:border-0">
        <Bar className="flex-2" />
        <Bar className="flex-1" />
        <Bar className="flex-1" />
        <Bar className="flex-1" />
      </span>
    ),
  },
  cards: {
    count: 3,
    className: "grid grid-cols-[repeat(auto-fill,minmax(min(100%,21.25rem),1fr))] gap-5",
    item: (index) => (
      <span key={index} className="flex min-h-47.5 flex-col gap-4 rounded-xl border border-border p-8 max-md:min-h-0 max-md:p-6">
        <span className="flex items-center gap-4">
          <Bar className="size-14 shrink-0 rounded-avatar" />
          <Bar className="h-5 w-1/2" />
        </span>
        <Bar />
        <Bar className="w-2/3" />
      </span>
    ),
  },
  metrics: {
    count: 3,
    className: "grid grid-cols-[repeat(auto-fit,minmax(min(100%,10rem),1fr))] gap-3",
    item: (index) => (
      <span key={index} className="flex flex-col gap-2 rounded-xl border border-border p-4">
        <Bar className="h-3 w-1/2" />
        <Bar className="h-7 w-2/3" />
      </span>
    ),
  },
  form: {
    count: 2,
    className: "flex flex-col gap-5",
    item: (index) => (
      <span key={index} className="flex flex-col gap-2">
        <Bar className="h-3 w-32" />
        <Bar className="h-13" />
      </span>
    ),
  },
};

export function skeletonCountOf(count: number | undefined, shown: number): number {
  return count !== undefined && Number.isSafeInteger(count) && count > 0 ? count : shown;
}

/** A placeholder in the shape of content still loading, standing still under reduced motion; it may sit inside running text. */
export function Skeleton({ shape = "line", count, label, className, ...props }: SkeletonProps) {
  const named = label ? { role: "status", "aria-label": label } : { "aria-hidden": true };
  if (shape === "line") return <span {...named} className={cn("h-4 w-full", bar, className)} {...props} />;
  const { count: shown, className: layout, item } = shapes[shape];
  const total = skeletonCountOf(count, shown);
  return (
    <span {...named} className={cn(layout, className)} {...props}>
      {Array.from({ length: total }, (_, index) => item(index, total))}
      {shape === "form" ? <Bar className="h-12 w-40" /> : null}
    </span>
  );
}
