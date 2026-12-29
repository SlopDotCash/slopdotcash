// spec/frontend/registry.md, "A page that acts on a project manifest needs a current registry and other pages show the last good registry labelled stale"; spec/frontend/registry.md, "A failed live registry read installs the last published registry labelled stale with its sync time, and both failing shows the error"; spec/frontend/requests.md, "Empty and denied never display retained rows as current data"; spec/frontend/presentation.md, "A dated sponsored-pools notice shows under the header until 12 December 2026 unless dismissed"
import { Alert, Button, cn, shell, Skeleton } from "@repo/ui";
import { RotateCcw } from "lucide-react";
import type { ReactNode } from "react";
import type { RouteKind } from "../../gen/app.ts";
import { type RegistryFreshness, registryBlocked, registryPolicy, staleBannerShown } from "../../gen/frontend__registry.ts";
import { pageOf } from "../../gen/frontend__routes.ts";
import { HomeHero } from "../screens/home/HomePage.tsx";
import { SponsoredPoolsNotice } from "../screens/home/SponsoredPoolsNotice.tsx";
import { formatDateTime } from "./format.ts";
import type { Frame } from "./pages.ts";
import type { PageRuntime } from "./runtime.vibe";

export type RegistryGateProps = {
  kind: RouteKind;
  freshness: RegistryFreshness | undefined;
  frame: Frame;
  onRetry: () => void;
  runtime?: PageRuntime;
  children?: ReactNode;
};

export function RegistryGate({ kind, freshness, frame, onRetry, runtime, children }: RegistryGateProps) {
  const policy = registryPolicy(pageOf(kind));
  if (freshness === undefined) {
    if (!registryBlocked(policy, { tag: "RegistryFailed" })) return <>{children}</>;
    return (
      <div role="status" aria-label="Loading" className={cn(shell, "flex flex-col gap-6 py-12")}>
        <Skeleton className="h-10 w-1/2" />
        <Skeleton shape="lines" />
      </div>
    );
  }
  if (registryBlocked(policy, freshness)) {
    const message = freshness.tag === "RegistryFailed" ? "Projects unavailable" : "This page needs current project data.";
    const unavailableBody = (
      <div className="flex flex-col items-start gap-4">
        <Alert variant="destructive" action={<Button variant="secondary" size="sm" onClick={onRetry}>Try again</Button>}>
          {message}
        </Alert>
        <p className="text-sm text-muted-foreground">
          <a href="/login">Sign in</a> · <a href="/account">Account</a>
        </p>
      </div>
    );
    if (kind === "Home") {
      return (
        <>
          <SponsoredPoolsNotice />
          <main className={cn(shell, "flex-1")}>
            <HomeHero runtime={runtime} />
            <section className="flex flex-col items-start gap-4 py-12">
              <h2 className="text-2xl font-bold text-foreground">Projects are unavailable</h2>
              {unavailableBody}
            </section>
          </main>
        </>
      );
    }
    return frame(unavailableBody, "Projects are unavailable");
  }
  return (
    <>
      {freshness.tag === "RegistryStale" && staleBannerShown(policy, freshness) ? (
        <aside aria-label="Project data status" className={cn(shell, "pt-4")}>
          <Alert
            variant="warn"
            announcement="Polite"
            action={
              <Button variant="ghost" size="icon" aria-label="Try again" title="Try again" onClick={onRetry}>
                <RotateCcw aria-hidden className="size-4" />
              </Button>
            }
          >
            Projects stale · {formatDateTime(freshness.syncedAt)}
          </Alert>
        </aside>
      ) : null}
      {children}
    </>
  );
}
