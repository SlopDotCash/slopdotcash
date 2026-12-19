import type { ComponentProps, ReactNode } from "react";
import { cn, focusRing } from "../lib/cn.ts";
import { Avatar } from "./Avatar.tsx";

export type IdentityProps = Omit<ComponentProps<"div">, "children"> & {
  /** The GitHub login, shown as written. */
  login: string;
  /** Where the login leads, such as the person's profile. */
  href?: string;
  /** The person's picture; their initial stands in without one. */
  avatarUrl?: string;
  /** One fact under the login, such as a role or a project. */
  detail?: ReactNode;
  /** `lg` is the heading of a profile page. */
  size?: "sm" | "md" | "lg";
};

/** A person as the product shows them: picture, login and, optionally, one fact. */
export function Identity({ login, href, avatarUrl, detail, size = "md", className, ...props }: IdentityProps) {
  const Name = size === "lg" ? "h1" : "span";
  const target = href?.trim() ? href.trim() : undefined;
  const shownDetail = typeof detail === "string" && detail.trim() === "" ? undefined : detail;
  return (
    <div className={cn("flex min-w-0 items-center", target && "relative", size === "lg" ? "gap-4" : "gap-2", className)} {...props}>
      <Avatar name={login} src={avatarUrl} size={size} />
      <div className="flex min-w-0 flex-col">
        <Name className={cn("min-w-0 wrap-anywhere", size === "lg" ? "text-2xl font-semibold" : "font-bold")}>
          {target ? (
            <a href={target} className={cn(focusRing, "rounded-sm hover:underline after:absolute after:top-1/2 after:left-0 after:h-full after:min-h-11 after:w-full after:min-w-11 after:-translate-y-1/2")}>
              {login}
            </a>
          ) : (
            login
          )}
        </Name>
        {shownDetail ? <span className="truncate text-xs text-muted-foreground">{shownDetail}</span> : null}
      </div>
    </div>
  );
}
