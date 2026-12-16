import type { ComponentProps, ReactNode } from "react";
import { cn, focusRing } from "../lib/cn.ts";

export type ExternalLinkProps = Omit<ComponentProps<"a">, "target" | "rel" | "href" | "children"> & {
  /** The address on another site. */
  href: string;
  /** What the link shows: its name, unless `label` gives one. */
  children: ReactNode;
  /** The accessible name, where what is shown is an icon or a short handle. */
  label?: string;
};

/** A link to another site, opened in a new tab without handing that site this page. */
export function externalHref(href: string): string | undefined {
  const url = URL.parse(href.trim());
  return url !== null && (url.protocol === "http:" || url.protocol === "https:") ? href.trim() : undefined;
}

export function ExternalLink({ href, label, className, children, ...props }: ExternalLinkProps) {
  const target = externalHref(href);
  if (target === undefined) return <a aria-label={label} className={cn("rounded-sm", className)} {...props}>{children}</a>;
  return <a href={target} aria-label={label} target="_blank" rel="noreferrer" className={cn(focusRing, "rounded-sm", className)} {...props}>{children}</a>;
}
