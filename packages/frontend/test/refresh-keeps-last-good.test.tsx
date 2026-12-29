// @vitest-environment happy-dom
// spec/frontend/requests.md, "Story: Read current data without losing the last good result"; spec/frontend/requests.md, "Only the current request may publish its validated result"
import { NETWORKS } from "@repo/settlement/kernels/networks";
import { Effect, Layer, ManagedRuntime } from "effect";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import type { Route } from "../gen/app.ts";
import { retryOnce } from "../src/app/hooks.ts";
import { type PageRuntime, pageServices } from "../src/app/runtime.vibe";
import { SPONSOR_PROGRAMME_TERMS } from "../src/reads/sponsorProgrammes.vibe";
import { PrizeView } from "../src/screens/prizes/PrizePage.tsx";
import { potKey, prizeRuntime } from "../src/screens/prizes/reads.vibe";
import { SponsorProgrammePage } from "../src/screens/public/SponsorProgrammePage.tsx";
import { BrowserSession } from "../src/session/browserSession.vibe";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const json = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }));

const route: Route = { kind: "Prize", projectId: "", cycleId: "", login: "", owner: "", repo: "", number: "", caseId: "", prizeId: "pz_1" };

function runtimeWith(fetcher: typeof globalThis.fetch): PageRuntime {
  return ManagedRuntime.make(Layer.provideMerge(pageServices(route), Layer.succeed(FetchHttpClient.Fetch, fetcher)));
}

function setValue(element: HTMLInputElement, value: string) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(element, value);
  element.dispatchEvent(new Event("input", { bubbles: true }));
  element.dispatchEvent(new Event("change", { bubbles: true }));
}

it("a failed prize refresh keeps the last loaded prize labelled stale", async () => {
  const now = Math.floor(Date.now() / 1000);
  const day = 86_400;
  const pot = {
    id: "pz_1",
    title: "Parser prize",
    description: "A prize for parser work merged in the window.",
    sponsor: { login: "octo", githubId: "1401" },
    repositories: [{ projectId: "parser", fullName: "acme/parser", projectStatus: "active" }],
    network: "base-mainnet",
    token: NETWORKS["base-mainnet"].assets[0]?.address ?? "",
    rule: "picks",
    statedAmount: "100000000",
    windowStart: now - day,
    windowEnd: now + 7 * day,
    payoutDeadline: now + 21 * day,
    prizeId: `0x${"11".repeat(32)}`,
    status: "registered",
    vault: `0x${"ab".repeat(20)}`,
    owner: `0x${"0c".repeat(20)}`,
    chain: { readAt: now, freeBalance: "100000000", totalDeposited: "100000000", funded: true, frozen: false },
  };
  let failRefresh = false;
  const fetcher: typeof globalThis.fetch = (input, init) => {
    const request = new Request(input, init);
    const path = new URL(request.url, "https://slop.cash").pathname;
    if (path === "/api/v1/project-session") return json(200, { session: null });
    if (path === "/api/v1/prizes/pz_1") return failRefresh ? json(500, { error: "unavailable", message: "Unavailable." }) : json(200, pot);
    return json(404, { error: "not_found" });
  };
  const runtime = runtimeWith(fetcher);
  await runtime.runPromise(Effect.flatMap(BrowserSession, (session) => session.observe("load")));
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  try {
    act(() => {
      root.render(<PrizeView runtime={runtime} route={route} followMs={20} stepWaitMs={20} />);
    });
    await vi.waitFor(() => expect(host.textContent).toContain("Parser prize"));
    failRefresh = true;
    act(() => {
      retryOnce(prizeRuntime(runtime), potKey("pz_1"));
    });
    await vi.waitFor(() => expect(host.textContent).toContain("This prize could not be refreshed. Showing the last loaded prize."));
    expect(host.textContent).toContain("Parser prize");
    expect(host.textContent).toContain("A prize for parser work merged in the window.");
  } finally {
    await act(() => Promise.resolve(root.unmount()));
    host.remove();
    await runtime.dispose();
  }
});

it("a failed sponsor programme refresh keeps the last loaded programme and its success notice", async () => {
  const programme = {
    id: "acme-alpha-q1",
    projectId: "proj-alpha",
    sponsorGithubId: "202",
    sponsorLogin: "acme-sponsor",
    sponsorName: "Acme Foundation",
    sponsorWebsite: null,
    startMonth: "2026-12",
    months: 3,
    monthlyBudgetMinor: "5000000000",
    asset: "USDC",
    network: "base",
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
    outOfRotation: false,
    status: "active",
    createdAt: "2026-12-06T00:00:00.000Z",
    updatedAt: "2026-12-06T00:00:00.000Z",
  };
  let failRefresh = false;
  const fetcher: typeof globalThis.fetch = (input, init) => {
    const request = new Request(input, init);
    const path = new URL(request.url, "https://slop.cash").pathname;
    if (path === "/api/v1/project-session")
      return json(200, { session: { githubId: "202", githubLogin: "acme-sponsor", admin: false } });
    if (path === "/api/v1/projects")
      return json(200, {
        schemaVersion: "1",
        projects: [{ id: "proj-alpha", name: "Alpha", status: "active", listingTier: "verified", steward: { github: { actorId: "101" } } }],
      });
    if (path === "/api/v1/sponsor-programmes/acme-alpha-q1" && request.method === "GET")
      return failRefresh ? json(500, { error: "unavailable", message: "Unavailable." }) : json(200, { programme, receipts: [], intents: [] });
    if (path === "/api/v1/sponsor-programmes/acme-alpha-q1/deposits" && request.method === "POST") {
      failRefresh = true;
      return json(201, {
        programme: { ...programme, depositedMinor: "5000000000", availableMinor: "5000000000" },
        receipt: {
          id: "rcpt-2",
          programmeId: "acme-alpha-q1",
          kind: "deposit",
          month: "2026-12",
          amountMinor: "5000000000",
          targetProjectId: null,
          txHash: null,
          note: "",
          recordedAt: "2026-12-06T01:00:00.000Z",
        },
      });
    }
    return json(404, { error: "not_found" });
  };
  const runtime = runtimeWith(fetcher);
  await runtime.runPromise(Effect.flatMap(BrowserSession, (session) => session.observe("load")));
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  try {
    act(() => {
      root.render(<SponsorProgrammePage runtime={runtime} programmeId="acme-alpha-q1" />);
    });
    await vi.waitFor(() => expect(host.textContent).toContain("Sponsor controls"));
    const amount = host.querySelector<HTMLInputElement>('input[placeholder="5000"]');
    if (amount === null) throw new Error("deposit amount input missing");
    act(() => {
      setValue(amount, "5000");
    });
    const record = [...host.querySelectorAll("button")].find((entry) => entry.textContent?.trim() === "Record deposit");
    act(() => {
      record?.click();
    });
    await vi.waitFor(() =>
      expect(host.textContent).toContain("This sponsor programme could not be refreshed. Showing the last loaded programme."),
    );
    expect(host.textContent).toContain("Acme Foundation");
    expect(host.textContent).toContain("Deposit recorded.");
  } finally {
    await act(() => Promise.resolve(root.unmount()));
    host.remove();
    await runtime.dispose();
  }
});
