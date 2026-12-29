// @vitest-environment happy-dom
// spec/frontend/recordPages.md, "Story: See what members earned each month"; spec/frontend/recordPages.md, "Each month lists every member and every project with what they were paid"
import { scheduler } from "node:timers/promises";
import { Layer, ManagedRuntime } from "effect";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import type { Route } from "../gen/app.ts";
import { type PageRuntime, pageServices } from "../src/app/runtime.vibe";
import { EarningsBoardPage } from "../src/screens/public/EarningsBoardPage.tsx";

const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
const previousAct = environment.IS_REACT_ACT_ENVIRONMENT;
const opened: Array<{ readonly root: Root; readonly runtime: PageRuntime }> = [];
const route: Route = { kind: "Unknown", projectId: "", cycleId: "", login: "", owner: "", repo: "", number: "", caseId: "", prizeId: "" };

const jsonResponse = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const receipt = (projectId: string, asset: string, recipients: ReadonlyArray<{ githubUserId: string; received: string }>, total: string) => ({
  anchor: `${projectId}-2026-11-${asset.toLowerCase()}`,
  projectId,
  project: projectId,
  month: "2026-11",
  networkName: "Solana",
  asset,
  stable: asset === "USDC",
  contributors: recipients.length,
  total,
  fee: "0",
  feeExact: true,
  recipients: recipients.map((recipient, index) => ({
    githubUserId: recipient.githubUserId,
    login: null,
    received: recipient.received,
    transactions: [{ id: `tx-${projectId}-${index}`, url: `https://explorer.solana.com/tx/tx-${projectId}-${index}` }],
  })),
  own: null,
  privateRecords: false,
  reserved: null,
  firstSentAt: "2026-12-02T00:00:00.000Z",
  lastSentAt: "2026-12-02T00:00:00.000Z",
  merges: null,
});

const record = {
  builtAt: "2026-12-03T00:00:00.000Z",
  money: { transfers: 0, paidUsdc: 0, allocatedUsdc: 0, unclaimedUsdc: 0, platformFeeCollected: true, pools: [], settlements: [] },
  months: [],
  projects: [],
  proposal: { projectId: "alpha", cycleId: "2026-11", status: "paid", allocations: 1, capUsdc: 100, approvedUsdc: 100, generatedAt: "2026-12-01T00:00:00.000Z" },
  receipts: {
    builtAt: "2026-12-03T00:00:00.000Z",
    items: [
      receipt("alpha", "USDC", [{ githubUserId: "1", received: "60" }, { githubUserId: "2", received: "100" }], "160"),
      receipt("beta", "SLOP", [{ githubUserId: "1", received: "60" }], "60"),
    ],
  },
};

function runtime(): PageRuntime {
  const answer = (path: string) => {
    if (path === "/api/v1/project-session") return jsonResponse(200, { session: null });
    if (path === "/data/record.json") return jsonResponse(200, record);
    if (path === "/api/v1/payments/earnings-board/names") return jsonResponse(200, { members: [] });
    return jsonResponse(503, { error: "unavailable" });
  };
  const fetcher: typeof globalThis.fetch = (input) => Promise.resolve(answer(new URL(input instanceof Request ? input.url : String(input), "https://slop.cash").pathname));
  return ManagedRuntime.make(Layer.provideMerge(pageServices(route), Layer.succeed(FetchHttpClient.Fetch, fetcher)));
}

beforeAll(() => {
  environment.IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(async () => {
  for (const { root, runtime: openedRuntime } of opened.splice(0)) {
    await act(() => Promise.resolve(root.unmount()));
    await openedRuntime.dispose();
  }
  document.body.replaceChildren();
});

afterAll(() => {
  environment.IS_REACT_ACT_ENVIRONMENT = previousAct;
});

describe("the earnings board orders a month without adding unlike assets together", () => {
  it("a member paid in two assets is ordered by their largest single-asset amount (spec/frontend/recordPages.md, \"Story: See what members earned each month\"; spec/frontend/recordPages.md, \"Each month lists every member and every project with what they were paid\")", async () => {
    const pageRuntime = runtime();
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    opened.push({ root, runtime: pageRuntime });
    await act(() => Promise.resolve(root.render(<EarningsBoardPage runtime={pageRuntime} />)));
    for (let round = 0; round < 8; round += 1) {
      await act(async () => {
        await scheduler.wait(5);
      });
    }
    const memberRows = [...host.querySelectorAll("table")][0]?.querySelectorAll("tbody tr") ?? [];
    expect([...memberRows].map((row) => row.textContent)).toEqual(["Not named100 USDC", "Not named60 USDC · 60 SLOP"]);
  });
});
