// spec/app/index.md, "Story: Open a page by its address"; spec/frontend/routes.md, "Each route has one title, canonical and index policy, and private routes never name a private identifier"; spec/frontend/presentation.md, "The wordmark and footer domain follow the serving host"
import { extraRouteHead, extraRouteOf, useAddress, useNotFoundMounted } from "@repo/frontend/app";
import { CONTACT_EMAIL, CONTACT_MAILTO, SOURCE_REPOSITORY } from "@repo/frontend/platform/site";
import type { RegistryBoot } from "@repo/frontend/reads/registry";
import { Alert, Button, cn, ExternalLink, focusRing, Logo, NotFound, PageHeader, shell, SiteFooter, SiteHeader } from "@repo/ui";
import type { ManagedRuntime } from "effect";
import type { ReactNode } from "react";
import type { Machine } from "../gen/app.effect.vibe";
import { useMachine } from "../gen/app.react.ts";
import type { Route, RouteKind } from "../gen/app.ts";
import { type DocumentHead, documentHead, domainOf, type PrizeRecord } from "./head.ts";

export interface AppProps {
  runtime: ManagedRuntime.ManagedRuntime<Machine, unknown>;
  hostname: string;
  content?: (route: Route, frame: (children?: ReactNode, title?: string) => ReactNode) => ReactNode;
  account?: ReactNode;
  registry?: (render: (boot: RegistryBoot) => ReactNode) => ReactNode;
  prize?: (id: string, render: (pot: PrizeRecord | null) => ReactNode) => ReactNode;
}

const headings: Record<Exclude<RouteKind, "Unknown" | "Home">, (route: Route) => string> = {
  HowItWorks: () => "How Slop works",
  Sponsors: () => "Fund a project",
  CycleArchive: () => "Payment cycles",
  Cycle: (route) => route.cycleId,
  Points: () => "Contributors",
  Account: () => "Settings",
  Login: () => "Log in",
  Earnings: () => "Payouts",
  Inbox: () => "Inbox",
  Admin: () => "Admin",
  NewProject: () => "Add a project",
  VettingEvidence: () => "Private vetting evidence",
  SecurityCases: () => "Security cases",
  Project: (route) => route.projectId,
  ManageProject: () => "Manage project",
  SecurityProgram: (route) => `${route.projectId} security bounty`,
  Profile: (route) => route.login,
  Fee: () => "Submission fee",
  FeeReport: () => "Report deposit",
  Requested: () => "Requested repos",
  Prizes: () => "Prizes",
  Prize: () => "Prize",
  PrizeNew: () => "Start a prize",
  FundProject: () => "Fund this pool",
};

const page = cn(shell, "flex-1 py-8");
const framing = (heading?: string) => (children?: ReactNode, title = heading) => (
  <main className={page}>
    {title === undefined ? null : <PageHeader title={title} />}
    {children}
  </main>
);
const headingOnly: NonNullable<AppProps["content"]> = (_route, frame) => frame();

function Head({ head, titled = true }: { head: DocumentHead | undefined; titled?: boolean }) {
  const notFound = useNotFoundMounted();
  if (head === undefined) return null;
  return (
    <>
      {titled ? <title>{head.title}</title> : null}
      {notFound ? null : head.canonical === undefined ? <meta name="robots" content="noindex" /> : (
        <>
          <link rel="canonical" href={head.canonical} />
          <meta property="og:url" content={head.canonical} />
        </>
      )}
    </>
  );
}

/** @model spec/app/index.md */
export function App({ runtime, hostname, content, account, registry, prize }: AppProps) {
  const { state, cause } = useMachine(runtime);
  const address = useAddress();
  const route = state && state.opened > 0 ? state.route : undefined;

  if (cause) return <Alert variant="destructive" className="m-6">Slop could not load.</Alert>;
  if (!route) return <main aria-busy="true" className="min-h-dvh" />;

  const home = route.kind === "Home";
  const base = typeof location === "undefined" ? "https://slop.cash" : location.origin;
  const extra = route.kind === "Unknown" ? extraRouteOf(URL.parse(address, base)?.pathname ?? "/") : undefined;
  const extraHead = extra === undefined ? undefined : extraRouteHead(extra);
  const head = extraHead ?? documentHead(route, undefined);
  return (
    <div className="flex min-h-dvh flex-col">
      {head === undefined && route.kind === "Prize" && prize ? prize(route.prizeId, (pot) => <Head head={documentHead(route, undefined, pot)} />)
        : head === undefined && registry ? registry((boot) => <Head head={documentHead(route, boot)} />) : <Head head={head} titled={extraHead?.titledByPage !== true} />}
      <SiteHeader
        brand={<a href="/" aria-label="Slop home" className={cn(focusRing, "flex rounded-sm")}><Logo size="header" wordmark label={domainOf(hostname)} /></a>}
        nav={(
          <>
            <Button asChild variant="outline" size="sm" className="max-md:h-11"><a href="/slopbot">Slopbot</a></Button>
            <Button asChild variant="outline" size="sm" className="max-sm:hidden max-md:h-11"><a href="/how-it-works" aria-label="How it works">How It Works</a></Button>
          </>
        )}
        account={account ?? <Button asChild variant="inverse" size="sm" className="max-md:h-11"><a href="/login">Log in</a></Button>}
      />
      <div id="main" className="flex flex-1 flex-col">
        {route.kind === "Unknown" && extra === undefined ? (
          <NotFound className={page} />
        ) : (
          (content ?? headingOnly)(route, framing(route.kind === "Home" || route.kind === "Unknown" ? undefined : headings[route.kind](route)))
        )}
      </div>
      <SiteFooter compact={!home} brand={<Logo variant="inverse" size={home ? "xl" : "lg"} />}>
        <a href="/how-it-works">How it works</a>
        <a href="/blog">Blog</a>
        <ExternalLink href="https://slop.cash/go/slop-cash/sloperator">Sloperator</ExternalLink>
        <ExternalLink href="https://slop.cash/go/slop-cash/slop-tech">Slop Tech</ExternalLink>
        <ExternalLink href="https://slop.cash/go/slop-cash/vibestack">Vibestack</ExternalLink>
        <ExternalLink href={SOURCE_REPOSITORY}>GitHub</ExternalLink>
        <ExternalLink href="https://x.com/SlopCash">X</ExternalLink>
        <ExternalLink href="https://www.linkedin.com/company/slop-cash">LinkedIn</ExternalLink>
        <a href={CONTACT_MAILTO}>{CONTACT_EMAIL}</a>
      </SiteFooter>
    </div>
  );
}
