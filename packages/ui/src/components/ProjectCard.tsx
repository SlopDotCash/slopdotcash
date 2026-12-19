import { type ReactElement, type ReactNode, isValidElement, useState } from "react";
import { Slottable } from "@radix-ui/react-slot";
import { ArrowRight } from "lucide-react";
import { cn, focusRing } from "../lib/cn.ts";
import { initialOf } from "../lib/initial.ts";
import { Card, CardTitle } from "./Card.tsx";

export type ProjectCardProps = {
  /** The link to the project, without children: an `<a href>` or a router's link. The whole card becomes it; without one, as in a preview, it is no link. */
  children?: ReactElement;
  /** The project's name. */
  name: string;
  /**
   * The project's image: its custom image, else its GitHub owner's avatar, as the owner decided it. An image that
   * fails to load gives way to the name's first letter.
   * spec/frontend/presentation.md, "Setup presents Project, Rewards and Review with both skill previews".
   */
  image?: string;
  /** A mark at the start of the name, such as the security bounty's shield, read and wrapped with it. */
  icon?: ReactNode;
  /** Defers loading the image until the card nears the screen, for cards below the fold. */
  lazy?: boolean;
  description?: string;
  /** The amount line, already formatted, such as the month's pool. */
  amount?: string;
  /** What the amount is counted in or per, shown quieter after it, such as "/mo". */
  unit?: string;
  /** Tags after the amount, such as a status chip. */
  tags?: ReactNode;
  /** Small lines under the amount, such as the review budget or the maintainer's share. */
  lines?: ReactNode;
  /** One short line after the amount. */
  note?: string;
  className?: string;
};

const avatar = "size-14 shrink-0 rounded-avatar bg-popover";

/** A project in a list, as one link to its page: its picture and name, what it is, and what it pays. */
export function ProjectCard({ children, name, image, icon, lazy = false, description, amount, unit, tags, lines, note, className }: ProjectCardProps) {
  const link = isValidElement(children);
  const [failed, setFailed] = useState<string | null>(null);
  const shownName = name.trim() || "Unnamed project";
  const shownImage = image?.trim() || undefined;
  const shownDescription = description?.trim() || undefined;
  const shownAmount = amount?.trim() || undefined;
  const shownUnit = unit?.trim() || undefined;
  const shownNote = note?.trim() || undefined;
  return (
    <Card
      asChild={link}
      className={cn(
        "group grid min-h-47.5 min-w-0 grid-rows-[auto_1fr] gap-7 rounded-xl border-transparent p-8 max-md:min-h-0 max-md:p-6",
        link && [focusRing, "hover:border-primary motion-safe:transition-colors motion-safe:duration-base"],
        className,
      )}
    >
      {link ? <Slottable>{children}</Slottable> : null}
      <div className="flex items-center gap-4">
        {shownImage && failed !== shownImage ? (
          <img src={shownImage} alt="" aria-hidden width={56} height={56} decoding="async" loading={lazy ? "lazy" : undefined} onError={() => setFailed(shownImage)} className={cn(avatar, "object-cover")} />
        ) : (
          <span aria-hidden className={cn(avatar, "grid place-items-center text-2xl font-extrabold")}>{initialOf(shownName)}</span>
        )}
        <CardTitle className="min-w-0 flex-1 text-name leading-none font-extrabold tracking-tight break-words uppercase lg:text-2xl xl:text-3xl [&_svg]:inline-block [&_svg]:align-baseline [&_svg]:text-primary-hover">
          {icon ? <>{icon}{" "}</> : null}
          {shownName}
        </CardTitle>
        {link ? <ArrowRight aria-hidden className="size-6 shrink-0 text-muted-foreground group-hover:translate-x-0.5 group-hover:text-primary motion-safe:transition-transform motion-safe:duration-fast motion-safe:ease-standard" /> : null}
      </div>
      <div className="flex min-w-0 flex-col gap-4">
        {shownDescription ? <p className="max-w-165 text-base leading-summary text-muted-foreground max-md:text-copy xl:text-xl">{shownDescription}</p> : null}
        {shownAmount || tags ? (
          <p className="mt-auto flex flex-wrap items-baseline gap-x-2 gap-y-1.5">
            {shownAmount || shownUnit ? <span className="min-w-0 wrap-anywhere">
              {shownAmount ? <strong className="font-sans text-amount font-bold tracking-amount lg:text-amount-lg xl:text-4xl">{shownAmount}</strong> : null}
              {shownAmount && shownUnit ? " " : null}
              {shownUnit ? <span className="text-copy leading-page font-bold text-muted-foreground">{shownUnit}</span> : null}
            </span> : null}
            {tags}
          </p>
        ) : null}
        {lines ? <div className="flex flex-col gap-1 text-sm text-primary-hover">{lines}</div> : null}
        {shownNote ? <p className="text-sm text-muted-foreground">{shownNote}</p> : null}
      </div>
    </Card>
  );
}
