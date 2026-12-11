// @vitest-environment happy-dom
// spec/frontend/recordPages.md, "Story: Read the public record and published payout receipts without mistaking failure for an empty record"; spec/frontend/recordPages.md, "A failed record read shows unavailable with retry and never empty receipts, and remount drops pending answers"; spec/frontend/composition.md, "Account changes erase drafts and preserve every child invariant"; spec/backend/tangledLink.md, "Story: Link a Tangled account to a member"; spec/frontend/presentation.md, "Settings keeps wallet and email controls expanded without account navigation tabs"; spec/settlement/usdInvoices.md, "Story: Expose only vault-funded invoices in public "Funded by" receipts"; spec/backend/recruitingOptIn.md, "Story: Manage recruiting opt-in on account settings"; spec/backend/recruitingOptIn.md, "Story: Request an employer introduction strictly via Slop Inbox"; spec/backend/sponsorProgrammes.md, "Story: Set up and fund a sponsor programme under recorded rules"; spec/backend/sponsorProgrammes.md, "The project owner can never withdraw or redirect a sponsor's balance"; spec/backend/sponsorProgrammes.md, "Story: Reallocate or refund unspent funds when a project falls out of rotation"; spec/settlement/publicRecords.md, "A member is named on the earnings board only while their own saved choice is yes and their account is open and public"; spec/backend/walletSignIn.md, "Wallet sign-in starts on; turning it on needs a GitHub session; turning it off works from either session and ends every wallet session"; spec/frontend/navigation.md, "A private read belongs to the current account and navigation lifetime"
import { scheduler } from "node:timers/promises";
import { Effect, Layer, ManagedRuntime } from "effect";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import type { Route } from "../gen/app.ts";
import { type PageRuntime, pageServices } from "../src/app/runtime.vibe";
import { fundersValid } from "../src/reads/funders.vibe";
import { SPONSOR_PROGRAMME_TERMS } from "../src/reads/sponsorProgrammes.vibe";
import { EarningsBoardSetting } from "../src/screens/account/EarningsBoardSetting.tsx";
import { RecruitingOptIn } from "../src/screens/account/RecruitingOptIn.tsx";
import { TangledLink } from "../src/screens/account/TangledLink.tsx";
import { TraceCollection } from "../src/screens/account/TraceCollection.tsx";
import { WalletSignInSetting } from "../src/screens/account/WalletSignInSetting.tsx";
import { VaultFunders } from "../src/screens/funding/vault/VaultFunders.tsx";
import { InboxItem } from "../src/screens/inbox/InboxItem.tsx";
import { ReceiptsPage } from "../src/screens/public/ReceiptsPage.tsx";
import { RecordPage } from "../src/screens/public/RecordPage.tsx";
import { RecruitingDirectoryPage } from "../src/screens/public/RecruitingDirectoryPage.tsx";
import { SponsorProgrammePage } from "../src/screens/public/SponsorProgrammePage.tsx";
import { BrowserSession } from "../src/session/browserSession.vibe";

const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
const previousAct = environment.IS_REACT_ACT_ENVIRONMENT;
const opened: Array<{ readonly root: Root; readonly runtime: PageRuntime }> = [];

const accountRoute: Route = { kind: "Account", projectId: "", cycleId: "", login: "", owner: "", repo: "", number: "", caseId: "", prizeId: "" };
const unknownRoute: Route = { ...accountRoute, kind: "Unknown" };

const jsonResponse = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function sampleRecord(receiptCount: number) {
  return {
    builtAt: "2026-12-01T12:00:00.000Z",
    money: {
      transfers: 1,
      paidUsdc: 1250,
      allocatedUsdc: 1250,
      unclaimedUsdc: 0,
      platformFeeCollected: true,
      pools: [
        {
          projectId: "charter",
          month: "2026-10",
          capUsdc: 10000,
          allocatedUsdc: 1250,
          paidUsdc: 1250,
          transfers: 1,
          rows: 1,
          unclaimedRows: 0,
          unclaimedUsdc: 0,
          firstAt: "2026-11-04T00:00:00.000Z",
          exampleSignature: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        },
      ],
      settlements: [],
    },
    months: [],
    projects: [
      {
        id: "charter",
        name: "Charter",
        status: "active",
        kind: "monthly-pool",
        capDisplay: "$10,000",
        chain: "base",
        authority: "verified",
        repository: "https://github.com/slopdotcash/charter",
        prize: null,
      },
    ],
    proposal: {
      projectId: "charter",
      cycleId: "2026-10",
      status: "paid",
      allocations: 1,
      capUsdc: 10000,
      approvedUsdc: 1250,
      generatedAt: "2026-11-01T00:00:00.000Z",
    },
    receipts: {
      builtAt: "2026-12-01T12:00:00.000Z",
      items: Array.from({ length: receiptCount }, (_, index) => ({
        anchor: `charter-2026-1${index}`,
        projectId: "charter",
        project: `Charter ${index + 1}`,
        month: "2026-10",
        networkName: "Base",
        asset: "USDC",
        stable: true,
        contributors: 1,
        total: "$1,250",
        fee: "$25",
        feeExact: true,
        recipients: [{ login: "octocat", received: "$1,225", transactions: [{ id: `0x${String(index + 1).repeat(64)}`, url: "https://basescan.org/tx/0x1" }] }],
        own: null,
        privateRecords: false,
        reserved: null,
        firstSentAt: "2026-11-04T00:00:00.000Z",
        lastSentAt: "2026-11-04T00:00:00.000Z",
        merges: null,
      })),
    },
  };
}

function makeRuntime(route: Route, fetcher: typeof globalThis.fetch): PageRuntime {
  return ManagedRuntime.make(Layer.provideMerge(pageServices(route), Layer.succeed(FetchHttpClient.Fetch, fetcher)));
}

async function flush(rounds = 6): Promise<void> {
  for (let i = 0; i < rounds; i += 1) {
    await act(async () => {
      await scheduler.wait(5);
    });
  }
}

beforeAll(() => {
  environment.IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(async () => {
  for (const { root, runtime } of opened.splice(0)) {
    await act(() => Promise.resolve(root.unmount()));
    await runtime.dispose();
  }
  document.body.replaceChildren();
});

afterAll(() => {
  environment.IS_REACT_ACT_ENVIRONMENT = previousAct;
});

describe("recordPages remount and retry semantics", () => {
  it("drops pending in-flight answers on unmount and recovers cleanly after failure on Try again", async () => {
    let calls = 0;
    let releaseFirst: (() => void) | undefined;
    let mode: "hold" | "fail" | "ready" = "hold";

    const fetcher: typeof globalThis.fetch = async (input) => {
      const path = new URL(input instanceof Request ? input.url : String(input), "https://slop.cash").pathname;
      if (path === "/api/v1/project-session") return jsonResponse(200, { session: null });
      if (path === "/data/record.json") {
        calls += 1;
        if (mode === "hold") {
          await new Promise<void>((resolve) => {
            releaseFirst = resolve;
          });
          return jsonResponse(200, sampleRecord(1));
        }
        if (mode === "fail") return jsonResponse(503, { error: "unavailable" });
        return jsonResponse(200, sampleRecord(1));
      }
      return jsonResponse(404, { error: "not_found" });
    };

    const runtime = makeRuntime(unknownRoute, fetcher);
    const host = document.body.appendChild(document.createElement("div"));
    const root1 = createRoot(host);
    opened.push({ root: root1, runtime });

    await act(() => Promise.resolve(root1.render(<ReceiptsPage runtime={runtime} />)));
    await flush();
    expect(calls).toBe(1);
    expect(host.textContent).not.toContain("Charter 1");

    await act(() => Promise.resolve(root1.unmount()));
    releaseFirst?.();
    await flush();

    mode = "fail";
    const host2 = document.body.appendChild(document.createElement("div"));
    const root2 = createRoot(host2);
    opened.push({ root: root2, runtime });

    await act(() => Promise.resolve(root2.render(<ReceiptsPage runtime={runtime} />)));
    await flush();
    expect(calls).toBe(2);
    expect(host2.textContent).toContain("could not be loaded");
    expect(host2.textContent).not.toContain("The first receipt appears here");

    mode = "ready";
    const retryButton = [...host2.querySelectorAll("button")].find((btn) => btn.textContent?.includes("Try again"));
    expect(retryButton).toBeDefined();
    await act(() => Promise.resolve(retryButton?.click()));
    await flush();
    expect(calls).toBe(3);
    expect(host2.textContent).toContain("Charter 1");

    const host3 = document.body.appendChild(document.createElement("div"));
    const root3 = createRoot(host3);
    opened.push({ root: root3, runtime });
    await act(() => Promise.resolve(root3.render(<RecordPage runtime={runtime} />)));
    await flush();
    expect(calls).toBe(4);
    expect(host3.textContent).toContain("Charter");
  });
});

describe("TraceCollection v4 and account-switch cache eviction", () => {
  it("loads v4 traces with pagination, retries errors, and evicts private cache on sign-out", async () => {
    let failFirst = true;
    let fetchesForSeven = 0;
    let activeSession: { readonly githubId: string; readonly githubLogin: string; readonly admin: boolean } | null = {
      githubId: "7",
      githubLogin: "octo",
      admin: false,
    };

    const fetcher: typeof globalThis.fetch = (input, init) => {
      const request = new Request(input, init);
      const url = new URL(request.url, "https://slop.cash");
      if (url.pathname === "/api/v1/project-session") return Promise.resolve(jsonResponse(200, { session: activeSession }));
      if (url.pathname === "/api/v1/points/signout" && request.method === "POST") {
        activeSession = null;
        return Promise.resolve(jsonResponse(200, { signedOut: true }));
      }
      if (url.pathname === "/api/v1/traces/me") {
        const expected = request.headers.get("x-slop-expected-github-id");
        if (expected === "8") {
          return Promise.resolve(jsonResponse(200, { totals: { traces: 0, eligible: 0 }, traces: [], nextCursor: null }));
        }
        const cursor = url.searchParams.get("cursor");
        if (cursor === null) {
          fetchesForSeven += 1;
          if (failFirst) {
            failFirst = false;
            return Promise.resolve(jsonResponse(503, { message: "Temporary outage" }));
          }
          return Promise.resolve(
            jsonResponse(200, {
              totals: { traces: 2, eligible: 1 },
              traces: [
                {
                  runId: "run-1",
                  finalizedAt: "2026-12-02T10:00:00.000Z",
                  projectId: "charter",
                  repository: "slopdotcash/charter",
                  provider: "anthropic",
                  model: "claude-opus-4",
                  client: "claude-code",
                  termsVersion: "private-trace-v4",
                  doubling: "eligible",
                  pullRequestUrl: "https://github.com/slopdotcash/charter/pull/10",
                  pullRequest: {
                    outcome: "merged",
                    at: "2026-12-03T10:00:00.000Z",
                    mergeCommitSha: "a".repeat(40),
                  },
                },
              ],
              nextCursor: "cursor-2",
            }),
          );
        }
        return Promise.resolve(
          jsonResponse(200, {
            totals: { traces: 2, eligible: 1 },
            traces: [
              {
                runId: "run-2",
                finalizedAt: "2026-11-28T10:00:00.000Z",
                projectId: "eliza",
                repository: "elizaOS/eliza",
                provider: "openai",
                model: "codex-1",
                client: "codex",
                termsVersion: "private-trace-v3",
                doubling: "older_terms",
                pullRequestUrl: null,
                pullRequest: null,
              },
            ],
            nextCursor: null,
          }),
        );
      }
      return Promise.resolve(jsonResponse(404, { error: "not_found" }));
    };

    const runtime = makeRuntime(accountRoute, fetcher);
    await runtime.runPromise(Effect.flatMap(BrowserSession, (session) => session.observe("load")));
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    opened.push({ root, runtime });

    await act(() => Promise.resolve(root.render(<TraceCollection key="7" runtime={runtime} githubId="7" />)));
    await flush();
    expect(host.textContent).toContain("unavailable");

    const retryButton = [...host.querySelectorAll("button")].find((btn) => btn.textContent?.includes("Retry"));
    expect(retryButton).toBeDefined();
    await act(() => Promise.resolve(retryButton?.click()));
    await flush();
    expect(host.textContent).toContain("Qualifies (checked at merge)");
    expect(host.textContent).toContain("v4");

    const moreButton = [...host.querySelectorAll("button")].find((btn) => btn.textContent?.includes("More"));
    expect(moreButton).toBeDefined();
    await act(() => Promise.resolve(moreButton?.click()));
    await flush();
    expect(host.textContent).toContain("uploaded under earlier terms");
    expect(fetchesForSeven).toBe(2);

    await act(() => runtime.runPromise(Effect.flatMap(BrowserSession, (session) => session.signOut())));
    await act(() => Promise.resolve(root.render(null)));
    await flush();

    activeSession = { githubId: "8", githubLogin: "hubot", admin: false };
    await act(() => runtime.runPromise(Effect.flatMap(BrowserSession, (session) => session.observe("changed"))));
    await act(() => Promise.resolve(root.render(<TraceCollection key="8" runtime={runtime} githubId="8" />)));
    await flush();
    expect(host.textContent).toContain("No traces yet");
    expect(host.textContent).not.toContain("charter");

    activeSession = { githubId: "7", githubLogin: "octo", admin: false };
    await act(() => runtime.runPromise(Effect.flatMap(BrowserSession, (session) => session.observe("changed"))));
    await act(() => Promise.resolve(root.render(<TraceCollection key="7" runtime={runtime} githubId="7" />)));
    await flush();
    expect(fetchesForSeven).toBeGreaterThanOrEqual(3);
  });

  it("shows a closed pull request trace as not eligible and outside the qualifying count (spec/contributor/traceServer.md, \"A trace doubles accepted work only through its own single opened pull request, finalized by the merge, with a passing structural check\"; spec/contributor/traceServer.md, \"A pull request's merge or close reaches the runs that opened it from GitHub, never from the agent\")", async () => {
    const fetcher: typeof globalThis.fetch = (input, init) => {
      const request = new Request(input, init);
      const url = new URL(request.url, "https://slop.cash");
      if (url.pathname === "/api/v1/project-session") {
        return Promise.resolve(jsonResponse(200, { session: { githubId: "7", githubLogin: "octo", admin: false } }));
      }
      if (url.pathname === "/api/v1/traces/me") {
        const row = (runId: string, doubling: string, pullRequest: unknown) => ({
          runId,
          finalizedAt: "2026-12-02T10:00:00.000Z",
          projectId: "charter",
          repository: "slopdotcash/charter",
          provider: "anthropic",
          model: "claude-opus-4",
          client: "claude-code",
          termsVersion: "private-trace-v4",
          doubling,
          pullRequestUrl: "https://github.com/slopdotcash/charter/pull/10",
          pullRequest,
        });
        return Promise.resolve(
          jsonResponse(200, {
            totals: { traces: 3, eligible: 2 },
            traces: [
              row("run-closed", "pull_request_closed", { outcome: "closed", at: "2026-12-03T10:00:00.000Z", mergeCommitSha: null }),
              row("run-merged", "eligible", { outcome: "merged", at: "2026-12-03T10:00:00.000Z", mergeCommitSha: "a".repeat(40) }),
              row("run-open", "eligible", null),
            ],
            nextCursor: null,
          }),
        );
      }
      return Promise.resolve(jsonResponse(404, { error: "not_found" }));
    };

    const runtime = makeRuntime(accountRoute, fetcher);
    await runtime.runPromise(Effect.flatMap(BrowserSession, (session) => session.observe("load")));
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    opened.push({ root, runtime });

    await act(() => Promise.resolve(root.render(<TraceCollection key="7" runtime={runtime} githubId="7" />)));
    await flush();
    expect(host.textContent).toContain("Your traces (3) · qualifying 2");
    expect(host.textContent).toContain("Closed");
    expect(host.textContent).toContain("Not eligible: pull request closed");
    expect(host.textContent).not.toContain("qualifying 3");
    expect(host.textContent).toContain("Merged");
    expect(host.textContent).toContain("Qualifies (checked at merge)");
    expect(host.textContent).toContain("Not recorded");
  });

  it("evicts private data immediately for a still-mounted component sharing the same key on sign-out", async () => {
    let activeSession: { readonly githubId: string; readonly githubLogin: string; readonly admin: boolean } | null = {
      githubId: "7",
      githubLogin: "octo",
      admin: false,
    };
    let holdPostSignOut = false;

    const fetcher: typeof globalThis.fetch = (input, init) => {
      const request = new Request(input, init);
      const url = new URL(request.url, "https://slop.cash");
      if (url.pathname === "/api/v1/project-session") return Promise.resolve(jsonResponse(200, { session: activeSession }));
      if (url.pathname === "/api/v1/points/signout" && request.method === "POST") {
        activeSession = null;
        holdPostSignOut = true;
        return Promise.resolve(jsonResponse(200, { signedOut: true }));
      }
      if (url.pathname === "/api/v1/tangled-link" && request.method === "GET") {
        if (holdPostSignOut) return new Promise<Response>(() => undefined);
        return Promise.resolve(
          jsonResponse(200, { link: { handle: "secret-alice.tngl.sh", did: "did:plc:alice123", linkedAt: "2026-12-01T00:00:00.000Z" } }),
        );
      }
      return Promise.resolve(jsonResponse(404, { error: "not_found" }));
    };

    const runtime = makeRuntime(accountRoute, fetcher);
    await runtime.runPromise(Effect.flatMap(BrowserSession, (session) => session.observe("load")));
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    opened.push({ root, runtime });

    await act(() => Promise.resolve(root.render(<TangledLink key="same" runtime={runtime} githubId="7" />)));
    await flush();
    expect(host.textContent).toContain("@secret-alice.tngl.sh");

    await act(() => runtime.runPromise(Effect.flatMap(BrowserSession, (session) => session.signOut())));
    await flush();
    expect(host.textContent).not.toContain("@secret-alice.tngl.sh");
    expect(host.querySelector('[aria-label="Loading your Tangled link"]')).not.toBeNull();
  });
});

describe("TangledLink UI link, unlink, and loading skeleton", () => {
  it("renders a Skeleton while loading, displays linked handle, and unlinks cleanly", async () => {
    let linked: { readonly handle: string; readonly did: string; readonly linkedAt: string } | null = {
      handle: "alice.tngl.sh",
      did: "did:plc:alice123",
      linkedAt: "2026-12-01T00:00:00.000Z",
    };
    let unlinkedCalls = 0;
    let observedExpectedActor: string | null = null;
    let releaseRead: (() => void) | undefined;
    let readCount = 0;

    const fetcher: typeof globalThis.fetch = (input, init) => {
      const request = new Request(input, init);
      const path = new URL(request.url, "https://slop.cash").pathname;
      if (path === "/api/v1/project-session") return Promise.resolve(jsonResponse(200, { session: { githubId: "7", githubLogin: "octo", admin: false } }));
      if (path === "/api/v1/tangled-link" && request.method === "GET") {
        observedExpectedActor = request.headers.get("x-slop-expected-github-id");
        readCount += 1;
        if (readCount === 1) {
          return new Promise<Response>((resolve) => {
            releaseRead = () => resolve(jsonResponse(200, { link: linked }));
          });
        }
        return Promise.resolve(jsonResponse(200, { link: linked }));
      }
      if (path === "/api/v1/tangled-link" && request.method === "DELETE") {
        unlinkedCalls += 1;
        linked = null;
        return Promise.resolve(jsonResponse(200, { unlinked: true }));
      }
      return Promise.resolve(jsonResponse(404, { error: "not_found" }));
    };

    const runtime = makeRuntime(accountRoute, fetcher);
    await runtime.runPromise(Effect.flatMap(BrowserSession, (session) => session.observe("load")));
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    opened.push({ root, runtime });

    await act(() => Promise.resolve(root.render(<TangledLink key="7" runtime={runtime} githubId="7" />)));
    expect(host.querySelector('[aria-label="Loading your Tangled link"]')).not.toBeNull();
    expect(host.textContent).not.toContain("@alice.tngl.sh");

    releaseRead?.();
    await flush();
    expect(observedExpectedActor).toBe("7");
    expect(host.textContent).toContain("@alice.tngl.sh");

    const unlinkButton = [...host.querySelectorAll("button")].find((btn) => btn.textContent?.includes("Unlink"));
    expect(unlinkButton).toBeDefined();
    await act(() => Promise.resolve(unlinkButton?.click()));
    await flush();
    expect(unlinkedCalls).toBe(1);
    expect(host.textContent).toContain("Link Tangled account");
  });

  it('renders Funded by USD invoice attributions naming the real funder and linking the invoice and on-chain deposit (spec/settlement/usdInvoices.md, "Story: Expose only vault-funded invoices in public "Funded by" receipts"; spec/frontend/projections.md, "Story: Let anyone fund a project from its public page and see who funded")', async () => {
    const invoiceAttribution = {
      invoiceId: 1,
      invoiceNumber: "INV-2026-0001",
      programmeKind: "sponsor-programme",
      funderName: "Acme Foundation",
      funderUrl: "https://acme.example",
      amountCents: 500_000,
      currency: "USD" as const,
      fundedAt: "2026-12-06T00:06:00.000Z",
    };
    const attributedDeposit = {
      id: "base-mainnet:0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa:0",
      projectId: "eliza",
      network: "base-mainnet",
      chain: "base" as const,
      vault: "0x4444444444444444444444444444444444444444",
      depositor: "0x4444444444444444444444444444444444444444",
      githubLogin: "operator-login-should-not-show",
      amountBase: "5000000000",
      assetAddress: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
      assetDecimals: 6,
      transactionId: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      depositedAt: "2026-12-06T00:05:00.000Z",
      invoiceAttribution,
    };
    const validFunders = {
      projectId: "eliza",
      deposits: [
        attributedDeposit,
        {
          id: "base-mainnet:0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb:0",
          projectId: "eliza",
          network: "base-mainnet",
          chain: "base" as const,
          vault: "0x4444444444444444444444444444444444444444",
          depositor: "0x1111111111111111111111111111111111111111",
          githubLogin: "direct-funder",
          amountBase: "1000000",
          assetAddress: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
          assetDecimals: 6,
          transactionId: "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
          depositedAt: "2026-12-06T00:01:00.000Z",
        },
      ],
      total: 2,
      servedAt: "2026-12-06T00:10:00.000Z",
    };

    expect(fundersValid(validFunders, "eliza")).toBe(true);
    expect(
      fundersValid(
        {
          ...validFunders,
          deposits: [
            {
              ...attributedDeposit,
              invoiceAttribution: { ...invoiceAttribution, funderUrl: "javascript:alert(1)" },
            },
          ],
        },
        "eliza",
      ),
    ).toBe(false);

    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    try {
      await act(() => Promise.resolve(root.render(<VaultFunders view="FundersListed" funders={validFunders} onRetry={() => undefined} />)));
      const text = host.textContent ?? "";
      expect(text).toContain("Acme Foundation");
      expect(text).toContain("USD invoice INV-2026-0001");
      expect(text).toContain("direct-funder");
      expect(text).not.toContain("operator-login-should-not-show");
      const funderLink = [...host.querySelectorAll("a")].find((anchor) => anchor.textContent === "Acme Foundation");
      expect(funderLink?.getAttribute("href")).toBe("https://acme.example");
      const txLinks = [...host.querySelectorAll('a[aria-label="View deposit transaction"]')];
      expect(txLinks).toHaveLength(2);
    } finally {
      await act(() => Promise.resolve(root.unmount()));
      host.remove();
    }
  });
});

describe("Earnings board name setting account isolation", () => {
  it("shows each account its own saved choice and sends the expected actor on read and write", async () => {
    let actor = "7";
    const choices: Record<string, boolean> = { "7": true, "8": false };
    const expectedActors: Array<string | null> = [];
    const fetcher: typeof globalThis.fetch = async (input, init) => {
      const request = new Request(input, init);
      const url = new URL(request.url, "https://slop.cash");
      if (url.pathname === "/api/v1/project-session")
        return jsonResponse(200, { session: { githubId: actor, githubLogin: `user${actor}`, admin: false } });
      if (url.pathname === "/api/v1/payments/earnings-board/name") {
        const expected = request.headers.get("x-slop-expected-github-id");
        expectedActors.push(expected);
        if (expected !== actor) return jsonResponse(403, { error: "actor_changed", message: "Your account changed. Reload the page." });
        if (request.method === "GET") return jsonResponse(200, { shown: choices[actor] ?? false });
        const body = (await request.json()) as { shown: boolean };
        choices[actor] = body.shown;
        return jsonResponse(200, { shown: body.shown });
      }
      return jsonResponse(404, { error: "not_found" });
    };
    const runtime = makeRuntime(accountRoute, fetcher);
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    opened.push({ root, runtime });

    await act(() => Promise.resolve(root.render(<EarningsBoardSetting key="7" runtime={runtime} githubId="7" />)));
    await flush();
    expect(host.textContent).toContain("On.");

    actor = "8";
    await act(() => Promise.resolve(root.render(<EarningsBoardSetting key="8" runtime={runtime} githubId="8" />)));
    await flush();
    expect(host.textContent).toContain("Off.");
    expect(host.textContent).not.toContain("On.");

    const showButton = [...host.querySelectorAll("button")].find((btn) => btn.textContent?.includes("Show my name"));
    expect(showButton).toBeDefined();
    await act(() => Promise.resolve(showButton?.click()));
    await flush();
    expect(host.textContent).toContain("On.");
    expect(choices).toEqual({ "7": true, "8": true });
    expect(expectedActors).not.toContain(null);
    expect(expectedActors.slice(-2)).toEqual(["8", "8"]);
  });
});

describe("Recruiting opt-in, directory filtering, and Inbox presentation", () => {
  it("loads recruiting opt-in off by default, toggles on/off with expected actor, and evicts on sign-out", async () => {
    let activeSession: { readonly githubId: string; readonly githubLogin: string; readonly admin: boolean } | null = {
      githubId: "7",
      githubLogin: "octo",
      admin: false,
    };
    let holdPostSignOut = false;
    const expectedActors: Array<string | null> = [];
    let state = {
      optedIn: false,
      disclosure: "Turning this on lists your public GitHub login, languages, and projects in the recruiting directory and lets signed-in employers send introduction requests to your Slop Inbox. Slop never shares your email address and sends no recruiting emails.",
      languages: [] as ReadonlyArray<string>,
      projects: [] as ReadonlyArray<string>,
      note: "",
      updatedAt: null as string | null,
    };

    const fetcher: typeof globalThis.fetch = async (input, init) => {
      const request = new Request(input, init);
      const url = new URL(request.url, "https://slop.cash");
      if (url.pathname === "/api/v1/project-session") return jsonResponse(200, { session: activeSession });
      if (url.pathname === "/api/v1/points/signout" && request.method === "POST") {
        activeSession = null;
        holdPostSignOut = true;
        return jsonResponse(200, { signedOut: true });
      }
      if (url.pathname === "/api/v1/recruiting/opt-in" && request.method === "GET") {
        expectedActors.push(request.headers.get("x-slop-expected-github-id"));
        if (holdPostSignOut) return new Promise<Response>(() => undefined);
        return jsonResponse(200, state);
      }
      if (url.pathname === "/api/v1/recruiting/opt-in" && request.method === "POST") {
        expectedActors.push(request.headers.get("x-slop-expected-github-id"));
        const body = (await request.json()) as { optedIn: boolean; languages?: string[]; projects?: string[]; note?: string };
        state = {
          ...state,
          optedIn: body.optedIn,
          languages: body.languages ?? state.languages,
          projects: body.projects ?? state.projects,
          note: body.note ?? state.note,
          updatedAt: body.optedIn ? "2026-12-06T01:00:00.000Z" : "2026-12-06T02:00:00.000Z",
        };
        return jsonResponse(200, state);
      }
      return jsonResponse(404, { error: "not_found" });
    };

    const runtime = makeRuntime(accountRoute, fetcher);
    await runtime.runPromise(Effect.flatMap(BrowserSession, (session) => session.observe("load")));
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    opened.push({ root, runtime });

    await act(() => Promise.resolve(root.render(<RecruitingOptIn key="same" runtime={runtime} githubId="7" />)));
    await flush();
    expect(host.textContent).toContain("Status: off");
    expect(host.textContent).toContain("never shares your email address");
    expect(host.querySelector('a[href="/recruiting"]')).not.toBeNull();

    const optInButton = [...host.querySelectorAll("button")].find((btn) => btn.textContent?.includes("Opt in to recruiting"));
    expect(optInButton).toBeDefined();
    await act(() => Promise.resolve(optInButton?.click()));
    await flush();
    expect(host.textContent).toContain("Status: opted in");

    const turnOffButton = [...host.querySelectorAll("button")].find((btn) => btn.textContent?.includes("Turn off"));
    expect(turnOffButton).toBeDefined();
    await act(() => Promise.resolve(turnOffButton?.click()));
    await flush();
    expect(host.textContent).toContain("Status: off");
    expect(expectedActors).toEqual(["7", "7", "7"]);

    await act(() => runtime.runPromise(Effect.flatMap(BrowserSession, (session) => session.signOut())));
    await flush();
    expect(host.textContent).not.toContain("Status: off");
    expect(host.querySelector('[aria-label="Loading recruiting settings"]')).not.toBeNull();
  });

  it("filters the recruiting directory via query parameters, preserves filter selects on zero matches, and renders recruiting Inbox notices cleanly", async () => {
    const requestedUrls: string[] = [];
    const allMembers = [
      {
        githubId: "42",
        login: "alice-dev",
        languages: ["TypeScript", "Rust"],
        projects: ["slop"],
        note: "Compiler systems",
        optedInAt: "2026-12-05T00:00:00.000Z",
      },
      {
        githubId: "43",
        login: "bob-dev",
        languages: ["Go"],
        projects: ["other"],
        note: "Backend Go",
        optedInAt: "2026-12-05T00:00:00.000Z",
      },
    ];

    const fetcher: typeof globalThis.fetch = (input) => {
      const url = new URL(input instanceof Request ? input.url : String(input), "https://slop.cash");
      if (url.pathname === "/api/v1/project-session") return Promise.resolve(jsonResponse(200, { session: null }));
      if (url.pathname === "/api/v1/recruiting/directory") {
        requestedUrls.push(`${url.pathname}${url.search}`);
        const lang = url.searchParams.get("language")?.toLowerCase() ?? "";
        const proj = url.searchParams.get("project")?.toLowerCase() ?? "";
        const members = allMembers.filter(
          (m) => (lang === "" || m.languages.some((l) => l.toLowerCase() === lang)) && (proj === "" || m.projects.some((p) => p.toLowerCase() === proj)),
        );
        return Promise.resolve(jsonResponse(200, { members, languages: ["Go", "Rust", "TypeScript"], projects: ["other", "slop"] }));
      }
      return Promise.resolve(jsonResponse(404, { error: "not_found" }));
    };

    history.replaceState(null, "", "/recruiting?language=go&project=SLOP");
    const runtime = makeRuntime(unknownRoute, fetcher);
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    opened.push({ root, runtime });

    await act(() => Promise.resolve(root.render(<RecruitingDirectoryPage runtime={runtime} />)));
    await flush();
    expect(requestedUrls).toContain("/api/v1/recruiting/directory?language=go&project=SLOP");
    expect(host.textContent).toContain("No opted-in contributors match the selected filters.");
    const langSelect = host.querySelector<HTMLSelectElement>("#recruiting-filter-language");
    const projSelect = host.querySelector<HTMLSelectElement>("#recruiting-filter-project");
    expect(langSelect?.value).toBe("Go");
    expect(projSelect?.value).toBe("slop");

    history.replaceState(null, "", "/recruiting");
    const noticeHost = document.body.appendChild(document.createElement("div"));
    const noticeRoot = createRoot(noticeHost);
    opened.push({ root: noticeRoot, runtime });
    await act(() =>
      Promise.resolve(
        noticeRoot.render(
          <ol>
            <InboxItem
              notice={{
                eventKey: "recruiting-intro:intro-1",
                kind: "project_revision",
                subject: "Acme",
                detail: "Recruiting introduction from @acme-hiring at Acme for Staff Engineer: Loved your Rust work.",
                actionPath: "/account#recruiting",
                sourceAt: "2026-12-06T12:00:00.000Z",
                createdAt: "2026-12-06T12:00:00.000Z",
                readAt: null,
              }}
              onMark={() => undefined}
              onAcknowledge={() => undefined}
            />
          </ol>,
        ),
      ),
    );
    expect(noticeHost.textContent).toContain("Recruiting introduction from Acme");
    expect(noticeHost.textContent).not.toContain("settings changed");
    expect(noticeHost.querySelector('a[href="/account#recruiting"]')?.getAttribute("aria-label")).toContain("Manage recruiting settings");
  });
});

function setControlValue(element: HTMLInputElement | HTMLSelectElement, value: string) {
  const prototype = element instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(prototype, "value");
  descriptor?.set?.call(element, value);
  element.dispatchEvent(new Event("input", { bubbles: true }));
  element.dispatchEvent(new Event("change", { bubbles: true }));
}

describe("SponsorProgrammePage setup, signable terms, and sponsor-only controls", () => {
  it(`signs canonical terms (unchecked by default), creates a programme, hides controls from project owners, and lets sponsors manage out-of-rotation intents (spec/backend/sponsorProgrammes.md, "Story: Set up and fund a sponsor programme under recorded rules"; spec/backend/sponsorProgrammes.md, "The project owner can never withdraw or redirect a sponsor's balance"; spec/backend/sponsorProgrammes.md, "Story: Reallocate or refund unspent funds when a project falls out of rotation")`, async () => {
    let createdBody: Record<string, unknown> | undefined;
    let depositBody: Record<string, unknown> | undefined;
    let intentBody: Record<string, unknown> | undefined;
    let executedIntent = false;
    let programme = {
      id: "acme-alpha-q1",
      projectId: "proj-alpha",
      sponsorGithubId: "202",
      sponsorLogin: "acme-sponsor",
      sponsorName: "Acme Foundation",
      sponsorWebsite: "https://acme.example",
      startMonth: "2026-12",
      months: 3,
      monthlyBudgetMinor: "5000000000",
      asset: "USDC" as const,
      network: "base" as const,
      rulesUrl: "https://acme.example/rules.md",
      rulesSha256: "a".repeat(64),
      termsVersion: SPONSOR_PROGRAMME_TERMS.version,
      termsSha256: SPONSOR_PROGRAMME_TERMS.sha256,
      termsAcceptedAt: "2026-12-06T00:00:00.000Z",
      feeBasisPoints: 1000,
      depositedMinor: "0",
      spentMinor: "0",
      reallocatedMinor: "0",
      refundedMinor: "0",
      availableMinor: "0",
      outOfRotation: true,
      status: "active" as const,
      createdAt: "2026-12-06T00:00:00.000Z",
      updatedAt: "2026-12-06T00:00:00.000Z",
    };
    const receipts: Array<Record<string, unknown>> = [
      {
        id: "rcpt-1",
        programmeId: "acme-alpha-q1",
        kind: "terms_signed",
        month: "2026-12",
        amountMinor: "0",
        targetProjectId: null,
        txHash: null,
        note: `Accepted ${SPONSOR_PROGRAMME_TERMS.version}`,
        recordedAt: "2026-12-06T00:00:00.000Z",
      },
    ];
    let intents: Array<Record<string, unknown>> = [];
    let currentSessionUser = { githubId: "202", githubLogin: "acme-sponsor", admin: false };

    const fetcher: typeof globalThis.fetch = async (input, init) => {
      const request = new Request(input, init);
      const path = new URL(request.url, "https://slop.cash").pathname;
      if (path === "/api/v1/project-session") return jsonResponse(200, { session: currentSessionUser });
      if (path === "/api/v1/projects") {
        return jsonResponse(200, {
          schemaVersion: "1",
          projects: [
            { id: "proj-alpha", name: "Alpha", status: "active", listingTier: "verified", steward: { github: { actorId: "101" } } },
            { id: "proj-beta", name: "Beta", status: "active", listingTier: "verified", steward: { github: { actorId: "101" } } },
          ],
        });
      }
      if (path === "/api/v1/sponsor-programmes" && request.method === "GET") {
        return jsonResponse(200, { programmes: createdBody === undefined ? [] : [programme] });
      }
      if (path === "/api/v1/sponsor-programmes" && request.method === "POST") {
        createdBody = (await request.json()) as Record<string, unknown>;
        return jsonResponse(201, { programme });
      }
      if (path === "/api/v1/sponsor-programmes/acme-alpha-q1" && request.method === "GET") {
        return jsonResponse(200, { programme, receipts, intents });
      }
      if (path === "/api/v1/sponsor-programmes/acme-alpha-q1/deposits" && request.method === "POST") {
        depositBody = (await request.json()) as Record<string, unknown>;
        programme = { ...programme, depositedMinor: "5000000000", availableMinor: "5000000000" };
        const receipt = {
          id: "rcpt-2",
          programmeId: "acme-alpha-q1",
          kind: "deposit",
          month: "2026-12",
          amountMinor: "5000000000",
          targetProjectId: null,
          txHash: null,
          note: "Initial funding",
          recordedAt: "2026-12-06T01:00:00.000Z",
        };
        receipts.push(receipt);
        return jsonResponse(201, { programme, receipt });
      }
      if (path === "/api/v1/sponsor-programmes/acme-alpha-q1/intents" && request.method === "POST") {
        intentBody = (await request.json()) as Record<string, unknown>;
        const intent = {
          id: "int-1",
          programmeId: "acme-alpha-q1",
          kind: "reallocate",
          amountMinor: "5000000000",
          targetProjectId: "proj-beta",
          status: "pending",
          note: "Move to beta",
          createdAt: "2026-12-06T02:00:00.000Z",
          resolvedAt: null,
        };
        intents = [intent];
        const receipt = {
          id: "rcpt-3",
          programmeId: "acme-alpha-q1",
          kind: "reallocation_intent",
          month: null,
          amountMinor: "5000000000",
          targetProjectId: "proj-beta",
          txHash: null,
          note: "Move to beta",
          recordedAt: "2026-12-06T02:00:00.000Z",
        };
        receipts.push(receipt);
        return jsonResponse(201, { programme, intent, receipt });
      }
      if (path === "/api/v1/sponsor-programmes/acme-alpha-q1/intents/int-1/execute" && request.method === "POST") {
        executedIntent = true;
        programme = { ...programme, reallocatedMinor: "5000000000", availableMinor: "0" };
        intents = [{ ...intents[0], status: "executed", resolvedAt: "2026-12-06T03:00:00.000Z" }];
        const receipt = {
          id: "rcpt-4",
          programmeId: "acme-alpha-q1",
          kind: "reallocation_executed",
          month: null,
          amountMinor: "5000000000",
          targetProjectId: "proj-beta",
          txHash: null,
          note: "Move to beta",
          recordedAt: "2026-12-06T03:00:00.000Z",
        };
        receipts.push(receipt);
        return jsonResponse(200, { programme, intent: intents[0], receipt });
      }
      return jsonResponse(404, { error: "not_found" });
    };

    const sponsorRuntime = makeRuntime(unknownRoute, fetcher);
    await sponsorRuntime.runPromise(Effect.flatMap(BrowserSession, (session) => session.observe("load")));
    const listHost = document.body.appendChild(document.createElement("div"));
    const listRoot = createRoot(listHost);
    opened.push({ root: listRoot, runtime: sponsorRuntime });

    await act(() => Promise.resolve(listRoot.render(<SponsorProgrammePage runtime={sponsorRuntime} />)));
    await flush();

    const openSetup = [...listHost.querySelectorAll("button")].find((button) => button.textContent?.includes("Set up a sponsor programme"));
    expect(openSetup).toBeDefined();
    await act(() => Promise.resolve(openSetup?.click()));
    await flush();

    const submitButton = [...listHost.querySelectorAll("button")].find((button) => button.textContent?.includes("Sign terms and create programme"));
    expect(submitButton?.disabled).toBe(true);

    const projectSelect = listHost.querySelector<HTMLSelectElement>("select");
    expect(projectSelect).not.toBeNull();
    if (projectSelect === null) return;
    await act(() => Promise.resolve(setControlValue(projectSelect, "proj-alpha")));

    const sponsorNameInput = listHost.querySelector<HTMLInputElement>('input[placeholder="Acme Foundation"]');
    const rulesUrlInput = listHost.querySelector<HTMLInputElement>('input[placeholder="https://acme.example/sponsor-rules-v1.md"]');
    const rulesShaInput = listHost.querySelector<HTMLInputElement>('input[placeholder="64 lowercase hex characters"]');
    expect(sponsorNameInput).not.toBeNull();
    expect(rulesUrlInput).not.toBeNull();
    expect(rulesShaInput).not.toBeNull();
    if (sponsorNameInput === null || rulesUrlInput === null || rulesShaInput === null) return;
    await act(() => {
      setControlValue(sponsorNameInput, "Acme Foundation");
      setControlValue(rulesUrlInput, "https://acme.example/rules.md");
      setControlValue(rulesShaInput, "a".repeat(64));
      return Promise.resolve();
    });

    const termsCheckbox = listHost.querySelector<HTMLButtonElement>('button[role="checkbox"]');
    expect(termsCheckbox?.getAttribute("aria-checked")).toBe("false");
    await act(() => Promise.resolve(termsCheckbox?.click()));
    await flush();
    expect(submitButton?.disabled).toBe(false);

    await act(() => Promise.resolve(submitButton?.click()));
    await flush();
    expect(createdBody?.termsVersion).toBe(SPONSOR_PROGRAMME_TERMS.version);
    expect(createdBody?.termsSha256).toBe(SPONSOR_PROGRAMME_TERMS.sha256);
    expect(createdBody?.projectId).toBe("proj-alpha");

    currentSessionUser = { githubId: "101", githubLogin: "proj-owner", admin: false };
    const ownerRuntime = makeRuntime(unknownRoute, fetcher);
    await ownerRuntime.runPromise(Effect.flatMap(BrowserSession, (session) => session.observe("load")));
    const ownerHost = document.body.appendChild(document.createElement("div"));
    const ownerRoot = createRoot(ownerHost);
    opened.push({ root: ownerRoot, runtime: ownerRuntime });
    await act(() => Promise.resolve(ownerRoot.render(<SponsorProgrammePage runtime={ownerRuntime} programmeId="acme-alpha-q1" />)));
    await flush();
    expect(ownerHost.textContent).toContain("Acme Foundation");
    expect(ownerHost.textContent).not.toContain("Sponsor controls");

    currentSessionUser = { githubId: "202", githubLogin: "acme-sponsor", admin: false };
    const detailRuntime = makeRuntime(unknownRoute, fetcher);
    await detailRuntime.runPromise(Effect.flatMap(BrowserSession, (session) => session.observe("load")));
    const detailHost = document.body.appendChild(document.createElement("div"));
    const detailRoot = createRoot(detailHost);
    opened.push({ root: detailRoot, runtime: detailRuntime });
    await act(() => Promise.resolve(detailRoot.render(<SponsorProgrammePage runtime={detailRuntime} programmeId="acme-alpha-q1" />)));
    await flush();
    expect(detailHost.textContent).toContain("Sponsor controls");

    const depositInput = detailHost.querySelector<HTMLInputElement>('input[placeholder="5000"]');
    expect(depositInput).not.toBeNull();
    if (depositInput === null) return;
    await act(() => Promise.resolve(setControlValue(depositInput, "5000")));
    const depositButton = [...detailHost.querySelectorAll("button")].find((button) => button.textContent?.trim() === "Record deposit");
    await act(() => Promise.resolve(depositButton?.click()));
    await flush();
    expect(depositBody?.amountMinor).toBe("5000000000");
    expect(detailHost.textContent).toContain("Deposit recorded.");

    const selects = detailHost.querySelectorAll("select");
    const targetSelect = selects[1];
    expect(targetSelect).toBeDefined();
    if (targetSelect === undefined) return;
    await act(() => Promise.resolve(setControlValue(targetSelect, "proj-beta")));
    const reallocateButton = [...detailHost.querySelectorAll("button")].find((button) => button.textContent?.includes("Request reallocation"));
    await act(() => Promise.resolve(reallocateButton?.click()));
    await flush();
    expect(intentBody?.kind).toBe("reallocate");
    expect(intentBody?.targetProjectId).toBe("proj-beta");

    const executeButton = [...detailHost.querySelectorAll("button")].find((button) => button.textContent?.includes("Execute intent"));
    expect(executeButton).toBeDefined();
    await act(() => Promise.resolve(executeButton?.click()));
    await flush();
    expect(executedIntent).toBe(true);
    expect(detailHost.textContent).toContain("Intent executed.");
    expect(detailHost.textContent).toContain("reallocation_executed");
  });
});

describe("Wallet sign-in setting account isolation", () => {
  it("shows each account its own saved choice and sends the expected actor on read and write", async () => {
    let actor = "7";
    const choices: Record<string, boolean> = { "7": true, "8": false };
    const expectedActors: Array<string | null> = [];
    const fetcher: typeof globalThis.fetch = async (input, init) => {
      const request = new Request(input, init);
      const url = new URL(request.url, "https://slop.cash");
      if (url.pathname === "/api/v1/project-session")
        return jsonResponse(200, { session: { githubId: actor, githubLogin: `user${actor}`, admin: false } });
      if (url.pathname === "/api/v1/points/wallet-sign-in/setting") {
        const expected = request.headers.get("x-slop-expected-github-id");
        expectedActors.push(expected);
        if (expected !== null && expected !== actor) return jsonResponse(403, { error: "actor_changed", message: "The signed-in account changed. Reload and try again." });
        if (request.method === "GET") return jsonResponse(200, { enabled: choices[actor] ?? false, signedInWith: "github" });
        const body = (await request.json()) as { enabled: boolean };
        choices[actor] = body.enabled;
        return jsonResponse(200, { enabled: body.enabled, signedInWith: "github" });
      }
      return jsonResponse(404, { error: "not_found" });
    };
    const runtime = makeRuntime(accountRoute, fetcher);
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    opened.push({ root, runtime });

    await act(() => Promise.resolve(root.render(<WalletSignInSetting key="7" runtime={runtime} githubId="7" />)));
    await flush();
    expect(host.textContent).toContain("On.");

    actor = "8";
    await act(() => Promise.resolve(root.render(<WalletSignInSetting key="8" runtime={runtime} githubId="8" />)));
    await flush();
    expect(host.textContent).toContain("Off.");
    expect(host.textContent).not.toContain("On.");

    const turnOnButton = [...host.querySelectorAll("button")].find((btn) => btn.textContent?.includes("Turn on"));
    expect(turnOnButton).toBeDefined();
    await act(() => Promise.resolve(turnOnButton?.click()));
    await flush();
    expect(host.textContent).toContain("On.");
    expect(choices).toEqual({ "7": true, "8": true });
    expect(expectedActors).not.toContain(null);
    expect(expectedActors.slice(-2)).toEqual(["8", "8"]);
  });

  it("a read sent for the previous account fails with retry instead of stale rows", async () => {
    const actor = "8";
    const fetcher: typeof globalThis.fetch = (input, init) => {
      const request = new Request(input, init);
      const url = new URL(request.url, "https://slop.cash");
      if (url.pathname === "/api/v1/project-session")
        return Promise.resolve(jsonResponse(200, { session: { githubId: actor, githubLogin: `user${actor}`, admin: false } }));
      if (url.pathname === "/api/v1/points/wallet-sign-in/setting") {
        const expected = request.headers.get("x-slop-expected-github-id");
        if (expected !== null && expected !== actor) return Promise.resolve(jsonResponse(403, { error: "actor_changed", message: "The signed-in account changed. Reload and try again." }));
        return Promise.resolve(jsonResponse(200, { enabled: false, signedInWith: "github" }));
      }
      return Promise.resolve(jsonResponse(404, { error: "not_found" }));
    };
    const runtime = makeRuntime(accountRoute, fetcher);
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    opened.push({ root, runtime });

    await act(() => Promise.resolve(root.render(<WalletSignInSetting key="7" runtime={runtime} githubId="7" />)));
    await flush();
    const retry = [...host.querySelectorAll("button")].find((btn) => btn.textContent?.includes("Retry"));
    expect(retry).toBeDefined();
    expect(host.textContent).not.toContain("On.");
    expect(host.textContent).not.toContain("Off.");
  });
});
