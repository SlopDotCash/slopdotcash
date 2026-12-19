import type { ComponentProps, ReactNode } from "react";
import { cn } from "../lib/cn.ts";

export type ListItemProps = Omit<ComponentProps<"li">, "title" | "children"> & {
  /** What the row is about, such as a payout, a payment, a message or a project. */
  title: ReactNode;
  /** A mark before the title, such as an `Avatar` or a `NetworkMark`. */
  leading?: ReactNode;
  /** One line of facts under the title. */
  detail?: ReactNode;
  /** A value at the row's end, such as a `TokenAmount` or a status. */
  trailing?: ReactNode;
  /** Controls for the row, after `trailing`. */
  actions?: ReactNode;
  /** Marks a row the person has not read yet, in weight and in words. */
  unread?: boolean;
  /** The word that says the row is unread. */
  unreadLabel?: string;
};

/** One row of a list: payouts, payment records, Inbox items and projects. Place it in a `ul` or `ol`. */
export function ListItem({ title, leading, detail, trailing, actions, unread = false, unreadLabel = "Unread", className, ...props }: ListItemProps) {
  const shownTitle = typeof title === "string" ? title.trim() || "Item" : title;
  const shownDetail = typeof detail === "string" ? detail.trim() || undefined : detail;
  const shownUnreadLabel = typeof unreadLabel === "string" && unreadLabel.trim() ? unreadLabel.trim() : "Unread";
  return (
    <li className={cn("flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-border py-3 last:border-0", className)} {...props}>
      {leading ? <div className="shrink-0">{leading}</div> : null}
      <div className="flex min-w-44 flex-1 flex-col gap-0.5">
        <div className={cn("flex min-w-0 items-center gap-2", unread ? "font-semibold text-foreground" : "font-medium")}>
          {unread ? (
            <span className="size-2 shrink-0 rounded-full bg-info">
              <span className="sr-only">{shownUnreadLabel}</span>
            </span>
          ) : null}
          <span className="min-w-0 wrap-anywhere">{shownTitle}</span>
        </div>
        {shownDetail ? <div className="min-w-0 text-sm wrap-anywhere text-muted-foreground">{shownDetail}</div> : null}
      </div>
      {trailing ? <div className="max-w-full shrink-0 text-right">{trailing}</div> : null}
      {actions ? <div className="flex max-w-full shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </li>
  );
}
