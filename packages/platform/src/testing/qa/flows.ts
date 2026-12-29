// spec/app/index.md, "Story: Open a page by its address"; spec/frontend/navigation.md, "Story: Resume an authorized destination after signing in"; spec/frontend/recordPages.md, "Story: Read the public record and published payout receipts without mistaking failure for an empty record"; spec/frontend/referralSettings.md, "Story: Keep the referral claim surface absent while referrals are deferred"; spec/frontend/views.md, "Story: Read the sponsor statistics without mistaking them for scores"; spec/frontend/presentation.md, "Story: Complete project setup with explicit independent readiness"; spec/backend/closureConsent.md, "The new form starts unchecked and an existing form reflects only its exact saved setting"
import {
  type QaEvidenceBundle,
  type QaOverflowFinding,
  type QaPageLike,
  type QaProbeOptions,
  type StoryFlow,
  attachQaProbes,
  defineStoryFlow,
  writeEvidenceBundle,
} from "vibestack/qa";
import { repoRoot } from "../paths.ts";

export interface QaViewport {
  readonly name: "desktop" | "mobile";
  readonly width: number;
  readonly height: number;
}

export const QA_VIEWPORTS: readonly [QaViewport, QaViewport] = [
  { name: "desktop", width: 1280, height: 800 },
  { name: "mobile", width: 390, height: 844 },
];

export interface QaRouteCase {
  readonly kind: string;
  readonly path: string;
  readonly auth: "public" | "member" | "owner" | "reporter" | "admin";
  readonly expectedHeading?: string;
  readonly allowNotFound?: boolean;
}

export const QA_PUBLIC_ROUTES: readonly QaRouteCase[] = [
  { kind: "Home", path: "/", auth: "public" },
  { kind: "HowItWorks", path: "/how-it-works", auth: "public", expectedHeading: "How Slop works" },
  { kind: "Sponsors", path: "/sponsors", auth: "public", expectedHeading: "Fund a project" },
  { kind: "CycleArchive", path: "/cycles", auth: "public", expectedHeading: "Payment cycles" },
  { kind: "Cycle", path: "/cycles/charter/2026-10", auth: "public" },
  { kind: "Points", path: "/points", auth: "public", expectedHeading: "Contributors" },
  { kind: "Project", path: "/projects/charter", auth: "public" },
  { kind: "SecurityProgram", path: "/projects/charter/security", auth: "public" },
  { kind: "Profile", path: "/contributors/slop-contributor", auth: "public" },
  { kind: "Requested", path: "/requested", auth: "public", expectedHeading: "Requested repos" },
  { kind: "Login", path: "/login", auth: "public", expectedHeading: "Log in" },
  { kind: "Fee", path: "/fee/slopdotcash/charter/7", auth: "public", expectedHeading: "Submission fee" },
  { kind: "FeeReport", path: "/fee/report/sc_qa000001", auth: "public", expectedHeading: "Report deposit" },
  { kind: "Unknown", path: "/nonexistent-route-404", auth: "public", expectedHeading: "Page not found", allowNotFound: true },
];

export const QA_EXTRA_ROUTES: readonly QaRouteCase[] = [
  { kind: "Record", path: "/record", auth: "public" },
  { kind: "Receipts", path: "/receipts", auth: "public" },
  { kind: "EarningsBoard", path: "/earnings-board", auth: "public" },
  { kind: "Deposit", path: "/deposit", auth: "public" },
  { kind: "Terms:referrals", path: "/referrals", auth: "public" },
  { kind: "Terms:buyback", path: "/buyback", auth: "public" },
  { kind: "Terms:october-allocation", path: "/october-allocation", auth: "public" },
  { kind: "Terms:sponsored-pools", path: "/sponsored-pools", auth: "public" },
  { kind: "Terms:privacy", path: "/privacy", auth: "public" },
  { kind: "Terms:secure-your-repo", path: "/secure-your-repo", auth: "public" },
  { kind: "Terms:learn", path: "/learn", auth: "public" },
  { kind: "Terms:slopbot", path: "/slopbot", auth: "public" },
  { kind: "Terms:slopbot/terms", path: "/slopbot/terms", auth: "public" },
  { kind: "Terms:slopbot/deposit-terms", path: "/slopbot/deposit-terms", auth: "public" },
  { kind: "CardDeposit", path: "/slopbot/deposit/slopdotcash/charter/7", auth: "public", expectedHeading: "Pay a deposit for your pull request" },
  { kind: "Report", path: "/report/slopdotcash/charter", auth: "public", expectedHeading: "Report a security problem" },
];

export const QA_PRIVATE_ROUTES: readonly QaRouteCase[] = [
  { kind: "Account", path: "/account", auth: "member", expectedHeading: "Settings" },
  { kind: "Earnings", path: "/earnings", auth: "member", expectedHeading: "Payouts" },
  { kind: "CardSetup", path: "/slopbot/setup", auth: "member", expectedHeading: "Set up cards for new contributors" },
  { kind: "Card", path: "/slopbot/card/slopdotcash/charter/7", auth: "member", expectedHeading: "Save a card for your pull request" },
  { kind: "Inbox", path: "/inbox", auth: "member", expectedHeading: "Inbox" },
  { kind: "NewProject", path: "/projects/new", auth: "owner", expectedHeading: "Add a project" },
  { kind: "ManageProject", path: "/projects/charter/manage", auth: "owner", expectedHeading: "Settings" },
  { kind: "SecurityCases", path: "/security", auth: "reporter", expectedHeading: "Security cases" },
  { kind: "Admin", path: "/admin", auth: "admin", expectedHeading: "Admin" },
  { kind: "VettingEvidence", path: "/vetting-evidence", auth: "admin", expectedHeading: "Vetting evidence" },
];

export const QA_LEGACY_REDIRECTS: ReadonlyArray<{ readonly from: string; readonly expectedPathname: string; readonly expectedHash?: string }> = [
  { from: "/verification", expectedPathname: "/how-it-works" },
  { from: "/projects", expectedPathname: "/" },
  { from: "/wallet", expectedPathname: "/account", expectedHash: "#wallets" },
  { from: "/projects/charter/funding", expectedPathname: "/projects/charter", expectedHash: "#funding" },
  { from: "/projects/charter/awards", expectedPathname: "/projects/charter", expectedHash: "#monthly-awards" },
  { from: "/projects/charter/manage#security-settings", expectedPathname: "/projects/charter/security" },
];

export const QA_STATIC_ENDPOINTS: readonly string[] = [
  "/SKILL.md",
  "/.well-known/agent-skills/index.json",
  "/sitemap.xml",
];

export interface QaBrowserPage extends QaPageLike {
  goto(url: string, options?: { readonly waitUntil?: "load" | "domcontentloaded" | "networkidle" | "commit" }): Promise<unknown>;
  setViewportSize(size: { readonly width: number; readonly height: number }): Promise<void>;
  url(): string;
}

export interface QaFlowRunOptions {
  readonly viewports?: readonly QaViewport[];
  readonly probeOptions?: QaProbeOptions;
  readonly emulatorOrigins?: readonly string[];
  readonly evidenceRoot?: string;
  readonly captureAriaSnapshot?: boolean;
  readonly allowFailedRequests?: boolean;
  readonly allowConsoleErrors?: boolean;
  readonly allowOverflow?: boolean;
}

export interface QaFlowRunResult {
  readonly flowId: string;
  readonly bundles: ReadonlyArray<{ readonly viewport: QaViewport["name"]; readonly bundle: QaEvidenceBundle }>;
}

export function filterVisibleOverflow(findings: readonly QaOverflowFinding[]): readonly QaOverflowFinding[] {
  return findings.filter(
    (item) =>
      !(
        item.kind === "clipped-text" &&
        (item.clientWidth ?? 0) <= 1 &&
        (item.clientHeight ?? 0) <= 1
      ),
  );
}

function summarizeFailures(
  bundle: QaEvidenceBundle,
  options: QaFlowRunOptions,
): string[] {
  const issues: string[] = [];
  if (!options.allowConsoleErrors && bundle.consoleErrors.length > 0) {
    issues.push(`consoleErrors(${bundle.consoleErrors.length}): ${bundle.consoleErrors.map((e) => e.text).join(" | ")}`);
  }
  if (bundle.pageErrors.length > 0) {
    issues.push(`pageErrors(${bundle.pageErrors.length}): ${bundle.pageErrors.join(" | ")}`);
  }
  if (!options.allowFailedRequests && bundle.failedRequests.length > 0) {
    issues.push(`failedRequests(${bundle.failedRequests.length}): ${bundle.failedRequests.map((r) => `${r.status} ${r.method ?? "GET"} ${r.url}`).join(" | ")}`);
  }
  const visibleOverflow = filterVisibleOverflow(bundle.overflowFindings);
  if (!options.allowOverflow && visibleOverflow.length > 0) {
    issues.push(`overflowFindings(${visibleOverflow.length}): ${formatOverflow(visibleOverflow)}`);
  }
  return issues;
}

function formatOverflow(findings: readonly QaOverflowFinding[]): string {
  return findings
    .slice(0, 6)
    .map((item) => `${item.kind} ${item.selector} (+${item.overflowPx}px${item.text ? ` "${item.text.slice(0, 40)}"` : ""})`)
    .join("; ");
}

function errorText(value: unknown): string {
  if (value instanceof Error) return value.message;
  if (typeof value === "string") return value;
  return JSON.stringify(value) ?? "unknown error";
}

export async function runQaStoryFlow<TContext extends { readonly page: QaBrowserPage }>(
  flow: StoryFlow<TContext>,
  context: TContext,
  options: QaFlowRunOptions = {},
): Promise<QaFlowRunResult> {
  const viewports = options.viewports ?? QA_VIEWPORTS;
  const evidenceRoot = options.evidenceRoot ?? repoRoot;
  const bundles: Array<{ readonly viewport: QaViewport["name"]; readonly bundle: QaEvidenceBundle }> = [];

  for (const viewport of viewports) {
    await context.page.setViewportSize({ width: viewport.width, height: viewport.height });
    const probe = attachQaProbes(context.page, {
      minErrorStatus: 400,
      ...options.probeOptions,
    });
    let thrown: unknown;
    try {
      await flow.run(context);
    } catch (error) {
      thrown = error;
    }
    const bundle = await probe.collect({
      storyId: flow.stories[0],
      checkOverflow: true,
      captureAriaSnapshot: options.captureAriaSnapshot ?? false,
      emulatorOrigins: options.emulatorOrigins,
      notes: [
        `flow=${flow.id}`,
        `viewport=${viewport.name}(${viewport.width}x${viewport.height})`,
        ...(thrown !== undefined ? [`error=${errorText(thrown)}`] : []),
      ],
    });
    probe.detach();
    bundles.push({ viewport: viewport.name, bundle });

    const issues = summarizeFailures(bundle, options);
    if (thrown !== undefined || issues.length > 0) {
      const failedBundle: QaEvidenceBundle = { ...bundle, status: "fail" };
      const written = writeEvidenceBundle(evidenceRoot, `${flow.id}-${viewport.name}`, failedBundle);
      if (thrown !== undefined) {
        const message = errorText(thrown);
        throw new Error(`QA flow "${flow.id}" [${viewport.name}] threw: ${message} (evidence: ${written.summaryPath})`);
      }
      throw new Error(`QA flow "${flow.id}" [${viewport.name}] failed probes: ${issues.join(" ; ")} (evidence: ${written.summaryPath})`);
    }
  }

  return { flowId: flow.id, bundles };
}

export function createRouteSweepFlow<TContext extends { readonly page: QaBrowserPage; readonly siteOrigin: string }>(
  id: string,
  title: string,
  stories: readonly [string, ...string[]],
  routes: readonly QaRouteCase[],
  verifyRoute?: (context: TContext, route: QaRouteCase) => Promise<void>,
): StoryFlow<TContext> {
  return defineStoryFlow<TContext>({
    id,
    title,
    stories,
    run: async (context) => {
      for (const route of routes) {
        await context.page.goto(`${context.siteOrigin}${route.path}`, { waitUntil: "load" });
        if (verifyRoute) {
          await verifyRoute(context, route);
        }
      }
    },
  });
}
