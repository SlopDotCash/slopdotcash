import type { ComponentProps } from "react";
import { Ban, Check, CircleAlert, CircleSlash, Clock, Dot, Eye, LoaderCircle, Lock, type LucideIcon, Pause, RectangleHorizontal, RefreshCw, Send, Wallet } from "lucide-react";
import type { Icon, Presentation } from "../../gen/ui__status.ts";
import { cn } from "../lib/cn.ts";
import { tones } from "../lib/tone.ts";

// spec/ui/status.md, "A presentation is a tone, an icon and a word"
const icons: Record<Icon, LucideIcon> = {
  Check,
  Clock,
  Wallet,
  Send,
  Pause,
  Alert: CircleAlert,
  Ban,
  Spinner: LoaderCircle,
  Placeholder: RectangleHorizontal,
  Lock,
  Eye,
  Dot,
  Slash: CircleSlash,
  Refresh: RefreshCw,
};

export type StatusIconProps = Omit<ComponentProps<"svg">, "children"> & { icon: Icon };

/** The one glyph of each icon of a presentation. Decorative unless named by `aria-label`: the word beside it says what it means. */
export function StatusIcon({ icon, className, "aria-label": ariaLabel, ...props }: StatusIconProps) {
  const recorded = typeof icon === "string" ? icon.trim().toLowerCase() : "";
  const shownIcon = (Object.keys(icons) as Array<keyof typeof icons>).find((name) => name.toLowerCase() === recorded) ?? "Dot";
  const Glyph = icons[shownIcon];
  const shownLabel = ariaLabel?.trim() ? ariaLabel.trim() : undefined;
  return (
    <Glyph
      aria-hidden={shownLabel ? undefined : true}
      aria-label={shownLabel}
      className={cn("size-4 shrink-0", shownIcon === "Spinner" && "motion-safe:animate-spin", shownIcon === "Placeholder" && "motion-safe:animate-pulse", className)}
      {...props}
    />
  );
}

export type StatusProps = Omit<ComponentProps<"span">, "children"> & {
  /** The state as its owning spec presents it: `readPresentation(…)` and the others of `gen/ui__status.ts`, or `paymentPresentation(…)` of the projections. */
  presentation: Presentation;
  /** A bordered pill in the tone's color, as a card's funding tag, rather than the bare icon and word. */
  badge?: boolean;
};

/**
 * A state as an icon and a word in its tone's color; the word is its accessible name.
 * @design design.md#design-system
 */
// spec/ui/status.md, "A presentation is a tone, an icon and a word"
export function Status({ presentation: { tone, icon, label }, badge = false, className, ...props }: StatusProps) {
  const recordedTone = typeof tone === "string" ? tone.trim().toLowerCase() : "";
  const shownTone = (Object.keys(tones) as Array<keyof typeof tones>).find((name) => name.toLowerCase() === recordedTone) ?? "Neutral";
  const shownLabel = typeof label === "string" && label.trim() ? label.trim() : "Status";
  return (
    <span
      className={cn(
        "inline-flex items-baseline gap-1.5",
        badge ? "rounded-md border border-current/25 bg-current/7 px-2.25 py-1.25 align-middle text-xs leading-snug font-bold wrap-anywhere" : "text-sm font-medium",
        tones[shownTone].text,
        className,
      )}
      {...props}
    >
      <StatusIcon icon={icon} className={cn("self-center", badge && "size-3.5")} />
      {shownLabel}
    </span>
  );
}
