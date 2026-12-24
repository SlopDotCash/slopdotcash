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
export function ExternalLink({ href, label, className, ...props }: ExternalLinkProps) {
  const address = typeof href === "string" ? href.trim() : "";
  const scheme = address.replace(/[\u0000-\u0020]+/g, "").toLowerCase();
  const safe = address !== "" && !/^(?:javascript|data|vbscript):/.test(scheme);
  const name = typeof label === "string" && label.trim() !== "" ? label.trim() : undefined;
  return <a href={safe ? address : undefined} aria-label={name} target={safe ? "_blank" : undefined} rel={safe ? "noreferrer noopener" : undefined} className={cn(focusRing, "rounded-sm", className)} {...props} />;
}
