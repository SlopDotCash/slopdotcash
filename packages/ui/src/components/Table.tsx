import type { ComponentProps } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { cn, focusRing, target } from "../lib/cn.ts";

export type TableProps = ComponentProps<"table"> & {
  /** Names the scrolling region that holds the table, for a person who reaches it by keyboard. */
  label: string;
};
export type TableSectionProps = ComponentProps<"tbody">;
export type TableRowProps = ComponentProps<"tr">;
export type TableHeadProps = ComponentProps<"th"> & {
  /** The order the column sorts the rows in, when it is the sorted column. */
  sort?: "ascending" | "descending" | "none";
  /** Asks to sort by this column; the column header becomes a button. */
  onSort?: () => void;
};
export type TableCellProps = ComponentProps<"td">;
export type TableCaptionProps = ComponentProps<"caption"> & {
  /** Keeps the caption for assistive technology only. */
  visuallyHidden?: boolean;
};

const arrows = { ascending: ArrowUp, descending: ArrowDown, none: ArrowUpDown };

/** Rows of values in columns. A wide table scrolls sideways within a region a keyboard can reach. */
export function Table({ label, className, ...props }: TableProps) {
  const shownLabel = typeof label === "string" && label.trim() ? label.trim() : "Table";
  return (
    <div role="region" aria-label={shownLabel} tabIndex={0} className={cn(focusRing, "w-full overflow-x-auto border-y border-border")}>
      <table className={cn("w-full caption-top text-sm", className)} {...props} />
    </div>
  );
}

/** The header rows of a `Table`. */
export function TableHeader({ className, ...props }: TableSectionProps) {
  return <thead className={cn("border-b border-border", className)} {...props} />;
}

/** The body rows of a `Table`. */
export function TableBody({ className, ...props }: TableSectionProps) {
  return <tbody className={cn("[&_tr:last-child]:border-0 [&_tr]:hover:bg-accent/40 [&_tr]:motion-safe:transition-colors [&_tr]:motion-safe:duration-fast [&_tr]:motion-safe:ease-standard", className)} {...props} />;
}

/** A row of a `Table`. */
export function TableRow({ className, ...props }: TableRowProps) {
  return <tr className={cn("border-b border-border", className)} {...props} />;
}

/** A column header; with `onSort` it sorts the rows and says in which order through `aria-sort`. */
export function TableHead({ sort, onSort, scope = "col", className, children, ...props }: TableHeadProps) {
  const recordedSort = typeof sort === "string" ? sort.trim().toLowerCase() : "";
  const shownSort = (["ascending", "descending", "none"] as const).find((key) => key === recordedSort);
  const Arrow = arrows[shownSort ?? "none"];
  const recordedScope = typeof scope === "string" ? scope.trim().toLowerCase() : "";
  const shownScope = (["col", "row", "colgroup", "rowgroup"] as const).find((key) => key === recordedScope) ?? "col";
  return (
    <th scope={shownScope} aria-sort={shownSort ?? (onSort ? "none" : undefined)} className={cn(onSort ? "h-11 py-0" : "py-3.75", "px-2.5 text-left font-bold whitespace-nowrap text-foreground", className)} {...props}>
      {onSort ? (
        <button type="button" onClick={onSort} className={cn(focusRing, target, "inline-flex items-center gap-1 rounded-sm hover:text-primary motion-safe:transition-colors motion-safe:duration-fast motion-safe:ease-standard")}>
          {children}
          <Arrow aria-hidden className="size-3.5" />
        </button>
      ) : (
        children
      )}
    </th>
  );
}

/** A cell of a `Table`. */
export function TableCell({ className, ...props }: TableCellProps) {
  return <td className={cn("px-2.5 py-3.75 align-middle", className)} {...props} />;
}

/** The table's title, read first by assistive technology. */
export function TableCaption({ visuallyHidden = false, className, ...props }: TableCaptionProps) {
  return <caption className={cn(visuallyHidden ? "sr-only" : "px-2.5 pt-3 pb-2 text-left text-ui font-semibold tracking-caps text-muted-foreground uppercase", className)} {...props} />;
}
