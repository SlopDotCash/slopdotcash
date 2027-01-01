// @vitest-environment happy-dom
// spec/frontend/recordPages.md, "Story: Read the public record and published payout receipts without mistaking failure for an empty record"; spec/frontend/recordPages.md, "Story: See what members earned each month"; spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates"
import { scheduler } from "node:timers/promises";
import { Layer, ManagedRuntime } from "effect";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import type { Route } from "../gen/app.ts";
import { type PageRuntime, pageServices } from "../src/app/runtime.vibe";
import { findHistoricalProject, findProject, listedProjects, loadRegistry } from "../src/reads/registry.vibe";
import { projectRuntime } from "../src/screens/projects/reads.vibe";
import { EarningsBoardPage } from "../src/screens/public/EarningsBoardPage.tsx";
import { ReceiptsPage } from "../src/screens/public/ReceiptsPage.tsx";

const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
const previousAct = environment.IS_REACT_ACT_ENVIRONMENT;
const opened: Array<{ readonly root: Root; readonly runtime: PageRuntime }> = [];
const route: Route = { kind: "Unknown", projectId: "", cycleId: "", login: "", owner: "", repo: "", number: "", caseId: "", prizeId: "" };

const jsonResponse = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const receipt = (projectId: string, project: string) => ({
  anchor: `${projectId}-2026-11`,
  projectId,
  project,
  month: "2026-11",
  networkName: "Solana",
  asset: "USDC",
  stable: true,
  contributors: 1,
  total: "100.00",
  fee: "2.00",
  feeExact: true,
  recipients: [{ login: "octocat", received: "100.00", transactions: [{ id: `tx-${projectId}`, url: `https://explorer.solana.com/tx/tx-${projectId}` }] }],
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
  proposal: { projectId: "charter", cycleId: "2026-11", status: "paid", allocations: 1, capUsdc: 100, approvedUsdc: 100, generatedAt: "2026-12-01T00:00:00.000Z" },
  receipts: { builtAt: "2026-12-03T00:00:00.000Z", items: [receipt("charter", "Charter"), receipt("feed", "Feed")] },
};

const registry = {
  schemaVersion: "1",
  projects: [
    { id: "charter", name: "Charter", slug: "charter", status: "active", listingTier: "community" },
    { id: "feed", name: "Feed", slug: "feed", status: "paused", listingTier: "retired" },
  ],
};

const offSlop = { ...registry, projects: registry.projects.slice(0, 1), partial: true };
const records = { schemaVersion: "1", projects: registry.projects.slice(1) };
type RegistryAnswers = boolean | "partial" | "partial without records";

function runtimeWith(registryUp: RegistryAnswers): PageRuntime {
  const answer = (path: string) => {
    if (typeof registryUp === "string" && path === "/api/v1/projects") return jsonResponse(200, offSlop);
    if (registryUp === "partial" && path === "/api/v1/project-records") return jsonResponse(200, records);
    if (path === "/api/v1/project-session") return jsonResponse(200, { session: null });
    if (path === "/data/record.json") return jsonResponse(200, record);
    if (path === "/api/v1/payments/earnings-board/names") return jsonResponse(200, { members: [] });
    if (path === "/api/v1/projects" && registryUp) return jsonResponse(200, registry);
    return jsonResponse(503, { error: "unavailable" });
  };
  const fetcher: typeof globalThis.fetch = (input) => Promise.resolve(answer(new URL(input instanceof Request ? input.url : String(input), "https://slop.cash").pathname));
  return ManagedRuntime.make(Layer.provideMerge(pageServices(route), Layer.succeed(FetchHttpClient.Fetch, fetcher)));
}

async function render(page: (runtime: PageRuntime) => React.ReactNode, registryUp: RegistryAnswers = true): Promise<HTMLElement> {
  const runtime = runtimeWith(registryUp);
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  opened.push({ root, runtime });
  await act(() => Promise.resolve(root.render(page(runtime))));
  for (let round = 0; round < 8; round += 1) {
    await act(async () => {
      await scheduler.wait(5);
    });
  }
  return host;
}

const projectLinks = (host: HTMLElement) =>
  [...host.querySelectorAll("a")].flatMap((a) => (a.textContent === "Charter" || a.textContent === "Feed" ? [[a.textContent, a.getAttribute("href")]] : []));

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

describe("record pages link a retired project to its history", () => {
  it("a project that is not on Slop keeps its name in the records and no project page, and unread records fail the live read (spec/backend/listing.md, \"A project that is not on Slop is on no public list and its public reads answer not found\"; spec/frontend/registry.md, \"A failed live registry read installs the last published registry labelled stale with its sync time, and both failing shows the error\")", async () => {
    const read = (answers: RegistryAnswers) => {
      const runtime = runtimeWith(answers);
      return projectRuntime(runtime).runPromise(loadRegistry()).finally(() => runtime.dispose());
    };
    const boot = await read("partial");
    expect([findProject(boot, "charter")?.name, findProject(boot, "feed"), findHistoricalProject(boot, "feed")?.name, listedProjects(boot).map((project) => project.id)]).toEqual(["Charter", undefined, "Feed", ["charter"]]);
    expect((await read("partial without records")).error).toBeDefined();
    const host = await render((runtime) => <ReceiptsPage runtime={runtime} />, "partial");
    expect(projectLinks(host).sort()).toEqual([
      ["Charter", "/projects/charter"],
      ["Feed", "/cycles?project=feed"],
    ]);
  });

  it("a receipt of a retired project links to its cycle archive (spec/frontend/recordPages.md, \"Story: Read the public record and published payout receipts without mistaking failure for an empty record\"; spec/frontend/projections.md, \"Project visibility, collection and installation have separate predicates\")", async () => {
    const host = await render((runtime) => <ReceiptsPage runtime={runtime} />);
    expect(projectLinks(host).sort()).toEqual([
      ["Charter", "/projects/charter"],
      ["Feed", "/cycles?project=feed"],
    ]);
  });

  it("the earnings board links a retired project's paid month to its cycle archive (spec/frontend/recordPages.md, \"Story: See what members earned each month\"; spec/frontend/projections.md, \"Project visibility, collection and installation have separate predicates\")", async () => {
    const host = await render((runtime) => <EarningsBoardPage runtime={runtime} />);
    expect(projectLinks(host).sort()).toEqual([
      ["Charter", "/projects/charter"],
      ["Feed", "/cycles?project=feed"],
    ]);
  });

  it("keeps the project page link while the registry cannot be read (spec/frontend/recordPages.md, \"Story: Read the public record and published payout receipts without mistaking failure for an empty record\")", async () => {
    const host = await render((runtime) => <ReceiptsPage runtime={runtime} />, false);
    expect(projectLinks(host).sort()).toEqual([
      ["Charter", "/projects/charter"],
      ["Feed", "/projects/feed"],
    ]);
  });
});
