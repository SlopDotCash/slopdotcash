// @vitest-environment happy-dom
// spec/settlement/monthly.md, "The owner may finalize early; the coordinator freezes at the cutoff unless the default is off"; spec/settlement/monthly.md, "A month with no complete ledger in its window is proposed late, with its cutoff 72 hours after the proposal is stored"; spec/frontend/projections.md, "Award, funding and settlement status are independent facts"
import { scheduler } from "node:timers/promises";
import { deploymentOrigins } from "@repo/platform/config";
import type { CycleIndexEntry } from "@repo/settlement/client";
import { parsePeriod, type Period } from "@repo/settlement/kernels/calendar";
import { Effect, Layer, ManagedRuntime } from "effect";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Route } from "../gen/app.ts";
import { formatDateTime } from "../src/app/format.ts";
import { type PageRuntime, pageServices } from "../src/app/runtime.vibe";
import { Deployment } from "../src/platform/config.vibe";
import { projectTermsOf, repositoryRegistryOf } from "../src/reads/registryTerms.ts";
import { CyclePage } from "../src/screens/cycles/CyclePage.tsx";
import { paidCycle } from "../src/screens/cycles/fixtures.ts";
import { awaitingApproval, cycleLifecycleLabel, cycleLifecyclePresentation } from "../src/screens/cycles/labels.ts";
import { ownerCutoffMs, shownCutoffMs, stagesOf } from "../src/screens/cycles/stages.ts";
import { PaymentHistory } from "../src/screens/projects/PaymentHistory.tsx";

const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
const previousAct = environment.IS_REACT_ACT_ENVIRONMENT;
const opened: Array<{ readonly root: Root; readonly runtime: PageRuntime }> = [];

const jsonResponse = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const projectFixture = {
  id: "slop",
  slug: "slop",
  name: "Slop",
  description: "GitHub-native incentive network for open source.",
  status: "active",
  listingTier: "featured",
  authority: { repositoryNodeId: "R_slop_1" },
  steward: { displayName: "Slop", github: { profileUrl: "https://github.com/SlopDotCash" } },
  links: { repository: "https://github.com/SlopDotCash/slopdotcash" },
  repositories: [
    {
      id: "SlopDotCash/slopdotcash",
      displayName: "SlopDotCash/slopdotcash",
      githubUrl: "https://github.com/SlopDotCash/slopdotcash",
      description: "Slop repository",
      integrationBranch: "develop",
    },
  ],
  skill: { sourcePath: "skills/contribute-to-slop" },
  reward: {
    kind: "monthly-pool",
    currency: "USDC",
    chain: "base",
    rewardStartAt: "2026-07-01T00:00:00.000Z",
    monthlyCapMinor: "1000000000",
    monthlyCapDisplay: "$1,000",
    feeBasisPoints: 200,
    fundingState: "committed",
  },
  rewardAsset: {
    kind: "stablecoin",
    network: "base",
    address: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
    symbol: "USDC",
    decimals: 6,
  },
};

function requirePeriod(value: string): Period {
  const parsed = parsePeriod(value);
  if (parsed === undefined) throw new Error(`Invalid period ${value}`);
  return parsed;
}

function makeCycleRecord(overrides: Partial<CycleIndexEntry> = {}): CycleIndexEntry {
  return {
    ...paidCycle,
    projectId: "slop",
    cycleId: "2026-11",
    kind: "monthly-pool",
    state: "review",
    generatedAt: "2026-12-01T00:00:00.000Z",
    contributionWindow: { from: "2026-11-01T00:00:00.000Z", to: "2026-12-01T00:00:00.000Z" },
    reviewEndsAt: "2026-12-15T00:00:00.000Z",
    approvedAt: null,
    settledAt: null,
    ...overrides,
  };
}

function makeRuntime(route: Route, fetcher: typeof globalThis.fetch): PageRuntime {
  const deploymentLayer = Layer.succeed(Deployment, {
    tier: "production",
    origins: deploymentOrigins("production"),
    pageOrigin: "https://slop.cash",
    localBackendOrigin: undefined,
    loginHref: (next: string) => Effect.succeed(next === "/" ? "/login" : `/login?next=${encodeURIComponent(next)}`),
  });
  return ManagedRuntime.make(Layer.merge(Layer.provideMerge(pageServices(route), Layer.succeed(FetchHttpClient.Fetch, fetcher)), deploymentLayer));
}

async function flush(rounds = 8): Promise<void> {
  for (let index = 0; index < rounds; index += 1) {
    await act(async () => {
      await scheduler.wait(5);
    });
  }
}

async function renderCyclePage(record: CycleIndexEntry, cutoffAt: string | null, nowIso: string, cutsReady: Promise<void> = Promise.resolve()): Promise<HTMLDivElement> {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(nowIso));
  const route: Route = { kind: "Cycle", projectId: record.projectId, cycleId: record.cycleId, login: "", owner: "", repo: "", number: "", caseId: "", prizeId: "" };
  const fetcher: typeof globalThis.fetch = (input) => {
    const pathname = new URL(input instanceof Request ? input.url : String(input), "https://slop.cash").pathname;
    if (pathname === "/api/v1/project-session") return Promise.resolve(jsonResponse(200, { session: null }));
    if (pathname === "/api/v1/projects") return Promise.resolve(jsonResponse(200, { schemaVersion: "1", projects: [projectFixture] }));
    if (pathname === "/data/cycles/index.json") return Promise.resolve(jsonResponse(200, { schemaVersion: "1", generatedAt: record.generatedAt, cycles: [record] }));
    if (pathname === `/api/v1/payments/projects/${record.projectId}/monthly/${record.cycleId}/cuts`) {
      return cutsReady.then(() => jsonResponse(200, { projectId: record.projectId, period: record.cycleId, cutoffAt, cuts: [] }));
    }
    return Promise.resolve(jsonResponse(404, { error: "not_found" }));
  };
  const runtime = makeRuntime(route, fetcher);
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  opened.push({ root, runtime });
  await act(() => Promise.resolve(root.render(<CyclePage runtime={runtime} route={route} repositoryRegistry={repositoryRegistryOf} projectTerms={projectTermsOf} />)));
  await flush();
  return host;
}

function progressItems(host: HTMLElement): ReadonlyArray<HTMLLIElement> {
  return [...host.querySelectorAll('ol[aria-label="Cycle progress"] > li')].filter((node): node is HTMLLIElement => node instanceof HTMLLIElement);
}

beforeAll(() => {
  environment.IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(async () => {
  for (const { root, runtime } of opened.splice(0)) {
    await act(() => Promise.resolve(root.unmount()));
    await runtime.dispose();
  }
  vi.useRealTimers();
  document.body.replaceChildren();
});

afterAll(() => {
  environment.IS_REACT_ACT_ENVIRONMENT = previousAct;
});

describe("Cycle detail status transitions with owner-changes cutoff", () => {
  it('advances a 2026-11 monthly pool to Awaiting approval and Approval stage after calendar cutoff even when reviewEndsAt is later (spec/settlement/monthly.md, "The owner may finalize early; the coordinator freezes at the cutoff unless the default is off"; spec/frontend/projections.md, "Award, funding and settlement status are independent facts")', async () => {
    const period = requirePeriod("2026-11");
    const record = makeCycleRecord({ reviewEndsAt: "2026-12-15T00:00:00.000Z" });
    const cutoff = ownerCutoffMs(period);
    const afterCutoffIso = "2026-12-05T00:00:00.000Z";
    const afterCutoffMs = Date.parse(afterCutoffIso);

    expect(cutoff).toBeDefined();
    expect(awaitingApproval(record, afterCutoffMs, cutoff)).toBe(true);
    expect(cycleLifecycleLabel(record, afterCutoffMs, cutoff)).toBe("Awaiting approval");
    expect(cycleLifecyclePresentation(record, afterCutoffMs, cutoff)).toEqual({ tone: "Caution", icon: "Clock", label: "Awaiting approval" });

    const staged = stagesOf({
      record,
      view: undefined,
      period,
      capMinor: 1_000_000_000n,
      from: record.contributionWindow.from,
      to: record.contributionWindow.to,
      nowMs: afterCutoffMs,
      servedCutoffAt: null,
    });
    expect(staged.current).toBe(2);
    expect(staged.stages[1]?.description).toBe(`Closed ${formatDateTime("2026-12-04T00:00:00.000Z")}`);
    expect(staged.stages[2]?.description).toBe("Awaiting owner");

    const host = await renderCyclePage(record, null, afterCutoffIso);
    const items = progressItems(host);
    expect(items).toHaveLength(4);
    expect(host.textContent).toContain("Awaiting approval");
    expect(host.textContent).not.toContain("Under review");
    expect(items[1]?.textContent).toContain(`Closed ${formatDateTime("2026-12-04T00:00:00.000Z")}`);
    expect(items[1]?.getAttribute("aria-current")).toBeNull();
    expect(items[2]?.textContent).toContain("Awaiting owner");
    expect(items[2]?.getAttribute("aria-current")).toBe("step");
  });

  it('transitions to Awaiting approval and Approval stage after cutoff when reviewEndsAt is null (spec/settlement/monthly.md, "The owner may finalize early; the coordinator freezes at the cutoff unless the default is off")', async () => {
    const period = requirePeriod("2026-11");
    const record = makeCycleRecord({ reviewEndsAt: null });
    const afterCutoffIso = "2026-12-05T00:00:00.000Z";
    const afterCutoffMs = Date.parse(afterCutoffIso);
    const cutoff = ownerCutoffMs(period);

    expect(awaitingApproval(record, afterCutoffMs, cutoff)).toBe(true);
    const staged = stagesOf({
      record,
      view: undefined,
      period,
      capMinor: 1_000_000_000n,
      from: record.contributionWindow.from,
      to: record.contributionWindow.to,
      nowMs: afterCutoffMs,
    });
    expect(staged.current).toBe(2);
    expect(staged.stages[2]?.description).toBe("Awaiting owner");

    const host = await renderCyclePage(record, null, afterCutoffIso);
    const items = progressItems(host);
    expect(host.textContent).toContain("Awaiting approval");
    expect(host.textContent).not.toContain("Under review");
    expect(items[1]?.getAttribute("aria-current")).toBeNull();
    expect(items[2]?.getAttribute("aria-current")).toBe("step");
    expect(items[2]?.textContent).toContain("Awaiting owner");
  });

  it('stays Under review with Owner changes active before cutoff (spec/settlement/monthly.md, "The owner may finalize early; the coordinator freezes at the cutoff unless the default is off")', async () => {
    const period = requirePeriod("2026-11");
    const record = makeCycleRecord({ reviewEndsAt: "2026-12-15T00:00:00.000Z" });
    const beforeCutoffIso = "2026-12-03T12:00:00.000Z";
    const beforeCutoffMs = Date.parse(beforeCutoffIso);
    const cutoff = ownerCutoffMs(period);

    expect(awaitingApproval(record, beforeCutoffMs, cutoff)).toBe(false);
    expect(cycleLifecycleLabel(record, beforeCutoffMs, cutoff)).toBe("Under review");

    const staged = stagesOf({
      record,
      view: undefined,
      period,
      capMinor: 1_000_000_000n,
      from: record.contributionWindow.from,
      to: record.contributionWindow.to,
      nowMs: beforeCutoffMs,
      servedCutoffAt: null,
    });
    expect(staged.current).toBe(1);
    expect(staged.stages[1]?.description).toBe(`Closes ${formatDateTime("2026-12-04T00:00:00.000Z")}`);
    expect(staged.stages[2]?.description).toBe("—");

    const host = await renderCyclePage(record, null, beforeCutoffIso);
    const items = progressItems(host);
    expect(host.textContent).toContain("Under review");
    expect(host.textContent).not.toContain("Awaiting approval");
    expect(items[1]?.textContent).toContain(`Closes ${formatDateTime("2026-12-04T00:00:00.000Z")}`);
    expect(items[1]?.getAttribute("aria-current")).toBe("step");
    expect(items[2]?.getAttribute("aria-current")).toBeNull();
  });

  it('uses servedCutoffAt for late-proposed months so status stays Under review until servedCutoffAt and advances at servedCutoffAt (spec/settlement/monthly.md, "A month with no complete ledger in its window is proposed late, with its cutoff 72 hours after the proposal is stored")', async () => {
    const period = requirePeriod("2026-11");
    const servedCutoffAt = "2026-12-13T12:00:00.000Z";
    const recordEarlyReviewEnd = makeCycleRecord({ reviewEndsAt: "2026-12-05T00:00:00.000Z" });
    const betweenCutoffsIso = "2026-12-06T00:00:00.000Z";
    const atServedCutoffIso = "2026-12-13T12:00:00.000Z";
    const cutoff = shownCutoffMs({ period, servedCutoffAt });

    expect(cutoff).toBe(Date.parse(servedCutoffAt));
    expect(awaitingApproval(recordEarlyReviewEnd, Date.parse(betweenCutoffsIso), cutoff)).toBe(false);
    expect(stagesOf({
      record: recordEarlyReviewEnd,
      view: undefined,
      period,
      capMinor: 1_000_000_000n,
      from: recordEarlyReviewEnd.contributionWindow.from,
      to: recordEarlyReviewEnd.contributionWindow.to,
      nowMs: Date.parse(betweenCutoffsIso),
      servedCutoffAt,
    }).current).toBe(1);

    const hostBefore = await renderCyclePage(recordEarlyReviewEnd, servedCutoffAt, betweenCutoffsIso);
    const itemsBefore = progressItems(hostBefore);
    expect(hostBefore.textContent).toContain("Under review");
    expect(hostBefore.textContent).not.toContain("Awaiting approval");
    expect(itemsBefore[1]?.textContent).toContain(`Closes ${formatDateTime(servedCutoffAt)}`);
    expect(itemsBefore[1]?.getAttribute("aria-current")).toBe("step");

    const recordLateReviewEnd = makeCycleRecord({ reviewEndsAt: "2026-12-15T00:00:00.000Z" });
    expect(awaitingApproval(recordLateReviewEnd, Date.parse(atServedCutoffIso), cutoff)).toBe(true);
    const hostAfter = await renderCyclePage(recordLateReviewEnd, servedCutoffAt, atServedCutoffIso);
    const itemsAfter = progressItems(hostAfter);
    expect(hostAfter.textContent).toContain("Awaiting approval");
    expect(hostAfter.textContent).not.toContain("Under review");
    expect(itemsAfter[1]?.textContent).toContain(`Closed ${formatDateTime(servedCutoffAt)}`);
    expect(itemsAfter[1]?.getAttribute("aria-current")).toBeNull();
    expect(itemsAfter[2]?.textContent).toContain("Awaiting owner");
    expect(itemsAfter[2]?.getAttribute("aria-current")).toBe("step");
  });

  it('keeps a late-proposed month under review while the served cutoff is still loading (spec/settlement/monthly.md, "A month with no complete ledger in its window is proposed late, with its cutoff 72 hours after the proposal is stored")', async () => {
    const cuts = Promise.withResolvers<void>();
    const record = makeCycleRecord({ generatedAt: "2026-12-05T00:00:00.000Z", reviewEndsAt: "2026-12-15T00:00:00.000Z" });
    const host = await renderCyclePage(record, "2026-12-07T12:00:00.000Z", "2026-12-06T00:00:00.000Z", cuts.promise);
    const pendingStatus = host.textContent?.match(/Awaiting approval|Under review/u)?.[0];
    const pendingStep = progressItems(host).findIndex((item) => item.getAttribute("aria-current") === "step");
    cuts.resolve();
    await flush();
    const loadedStatus = host.textContent?.match(/Awaiting approval|Under review/u)?.[0];
    const loadedStep = progressItems(host).findIndex((item) => item.getAttribute("aria-current") === "step");
    expect({ pendingStatus, pendingStep, loadedStatus, loadedStep }).toEqual({ pendingStatus: "Under review", pendingStep: 1, loadedStatus: "Under review", loadedStep: 1 });
  });

  it('keeps pre-automatic 2026-10 and external-prize-share cycles governed by reviewEndsAt without monthly cutoff (spec/frontend/projections.md, "Award, funding and settlement status are independent facts")', () => {
    const octoberPeriod = requirePeriod("2026-10");
    expect(ownerCutoffMs(octoberPeriod)).toBeUndefined();
    const octoberPending = makeCycleRecord({
      cycleId: "2026-10",
      contributionWindow: { from: "2026-10-01T00:00:00.000Z", to: "2026-11-01T00:00:00.000Z" },
      reviewEndsAt: "2026-11-15T00:00:00.000Z",
    });
    expect(stagesOf({
      record: octoberPending,
      view: undefined,
      period: octoberPeriod,
      capMinor: 1_000_000_000n,
      from: octoberPending.contributionWindow.from,
      to: octoberPending.contributionWindow.to,
      nowMs: Date.parse("2026-11-10T00:00:00.000Z"),
    }).current).toBe(1);
    expect(cycleLifecycleLabel(octoberPending, Date.parse("2026-11-10T00:00:00.000Z"), ownerCutoffMs(octoberPeriod))).toBe("Under review");
    expect(cycleLifecycleLabel(octoberPending, Date.parse("2026-11-15T00:00:00.000Z"), ownerCutoffMs(octoberPeriod))).toBe("Awaiting approval");
    expect(cycleLifecycleLabel(makeCycleRecord({ cycleId: "2026-10", reviewEndsAt: null }), Date.parse("2026-11-20T00:00:00.000Z"), ownerCutoffMs(octoberPeriod))).toBe("Under review");

    const novemberPeriod = requirePeriod("2026-11");
    const external = makeCycleRecord({
      kind: "external-prize-share",
      reviewEndsAt: "2026-12-15T00:00:00.000Z",
    });
    const externalStaged = stagesOf({
      record: external,
      view: undefined,
      period: novemberPeriod,
      capMinor: 0n,
      from: external.contributionWindow.from,
      to: external.contributionWindow.to,
      nowMs: Date.parse("2026-12-05T00:00:00.000Z"),
    });
    expect(externalStaged.current).toBe(1);
    expect(cycleLifecycleLabel(external, Date.parse("2026-12-05T00:00:00.000Z"))).toBe("Under review");

    const approved = makeCycleRecord({ state: "payment-ready", approvedAt: "2026-12-03T00:00:00.000Z" });
    expect(cycleLifecycleLabel(approved, Date.parse("2026-12-05T00:00:00.000Z"), ownerCutoffMs(novemberPeriod))).toBe("Approved");
    expect(stagesOf({
      record: approved,
      view: undefined,
      period: novemberPeriod,
      capMinor: 1_000_000_000n,
      from: approved.contributionWindow.from,
      to: approved.contributionWindow.to,
      nowMs: Date.parse("2026-12-05T00:00:00.000Z"),
    }).current).toBe(2);

    const paid = makeCycleRecord({ state: "paid", approvedAt: "2026-12-05T00:00:00.000Z", settledAt: "2026-12-10T00:00:00.000Z" });
    expect(cycleLifecycleLabel(paid, Date.parse("2026-12-11T00:00:00.000Z"), ownerCutoffMs(novemberPeriod))).toBe("Paid");
    expect(stagesOf({
      record: paid,
      view: undefined,
      period: novemberPeriod,
      capMinor: 1_000_000_000n,
      from: paid.contributionWindow.from,
      to: paid.contributionWindow.to,
      nowMs: Date.parse("2026-12-11T00:00:00.000Z"),
    }).current).toBe(3);
  });

  it('keeps a late-proposed month Under review in a payment-history list after the calendar cutoff until reviewEndsAt, matching the detail page (spec/settlement/monthly.md, "A month with no complete ledger in its window is proposed late, with its cutoff 72 hours after the proposal is stored"; spec/frontend/projections.md, "Award, funding and settlement status are independent facts")', async () => {
    const record = makeCycleRecord({ generatedAt: "2026-12-05T00:00:00.000Z", reviewEndsAt: "2026-12-15T00:00:00.000Z" });
    const afterCalendarCutoffMs = Date.parse("2026-12-06T00:00:00.000Z");
    const atReviewEndsMs = Date.parse("2026-12-15T00:00:00.000Z");

    expect(cycleLifecycleLabel(record, afterCalendarCutoffMs)).toBe("Under review");
    expect(cycleLifecycleLabel(record, atReviewEndsMs)).toBe("Awaiting approval");
    expect(cycleLifecyclePresentation(record, afterCalendarCutoffMs)).toEqual({ tone: "Notice", icon: "Dot", label: "Under review" });

    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    await act(() =>
      Promise.resolve(
        root.render(
          <PaymentHistory
            project={{ id: "slop", slug: "slop", name: "Slop", externalPrize: false }}
            cycles={{ status: "Current", value: [record] }}
            direct={{ status: "Current", value: [] }}
            nowMs={afterCalendarCutoffMs}
          />,
        ),
      ),
    );
    expect(host.textContent).toContain("Under review");
    expect(host.textContent).not.toContain("Awaiting approval");
    await act(() => Promise.resolve(root.unmount()));
  });
});
