import type { ReactNode } from "react";
import { ArrowRight } from "lucide-react";
import { cn } from "../lib/cn.ts";
import { Button } from "./Button.tsx";
import { PageHeader } from "./PageHeader.tsx";
import { StatusIcon } from "./Status.tsx";

export type NotFoundProps = {
  /** What was not found. */
  title?: string;
  /** Why, or where else to look. */
  children?: ReactNode;
  /** `section` where the route already provides its own `main`. */
  as?: "main" | "section";
  /** Where the way back leads, and what it says. */
  home?: { href: string; label: string };
  className?: string;
};

export function homeLinkOf(home: { href: string; label: string }): { href: string; label: string } | undefined {
  const href = home.href.trim();
  const readable = href.startsWith("/") || href.startsWith("#") || href.startsWith("?") || href.startsWith("./") || href.startsWith("../") || /^https?:\/\//iu.test(href);
  return readable && home.label.trim() !== "" ? home : undefined;
}

/** Stands where an address names no page or nothing the product lists, with the way back to the projects. */
export function NotFound({ title = "Page not found", children, as: Element = "main", home: given = { href: "/", label: "See open projects" }, className }: NotFoundProps) {
  const home = homeLinkOf(given);
  return (
    <Element className={cn("flex flex-col items-start gap-4", className)}>
      <PageHeader title={title} icon={<StatusIcon icon="Alert" className="size-6 text-muted-foreground" />} />
      {children}
      {home === undefined ? null : (
        <Button asChild>
          <a href={home.href}>
            {home.label}
            <ArrowRight aria-hidden className="size-4" />
          </a>
        </Button>
      )}
    </Element>
  );
}
