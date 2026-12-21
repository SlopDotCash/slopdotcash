// spec/frontend/views.md, "Merge rate tables count opened, merged and closed pull requests per model and per client for a chosen month and hide rows below the sample minimum"
import { describe, expect, it } from "vitest";
import { summarizeModelOutcomes } from "../src/projections/statistics.ts";

const snapshot = (pad: boolean) =>
  ({
    ledger: [],
    attributions: [],
    pullRequestOutcomes: [
      { id: pad ? " pr-1 " : "pr-1", state: pad ? " Merged " : "merged", models: [], clients: [], signed: false, actorId: pad ? " a1 " : "a1", openedAt: "2026-12-01T00:00:00.000Z" },
      { id: "pr-2", state: pad ? " CLOSED " : "closed", models: [], clients: [], signed: false, actorId: "a1", openedAt: "2026-12-02T00:00:00.000Z" },
      { id: "pr-3", state: pad ? " Open " : "open", models: [], clients: [], signed: false, actorId: "a1", openedAt: "2026-12-03T00:00:00.000Z" },
    ],
  }) as never;

describe("pull outcome spelling", () => {
  it("counts padded outcomes the same as ordinary ones", () => {
    expect(summarizeModelOutcomes(snapshot(true)).totals).toEqual(summarizeModelOutcomes(snapshot(false)).totals);
    expect(summarizeModelOutcomes(snapshot(false)).totals).toMatchObject({ openedPullRequests: 3, mergedPullRequests: 1, closedPullRequests: 1 });
  });
});
