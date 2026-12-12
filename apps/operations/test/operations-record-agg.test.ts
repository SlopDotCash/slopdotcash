import { describe, expect, it } from "vitest";
import { aggregateLeaderboard, aggregateModels } from "../src/release/record/agg.ts";


describe("record aggregation source ids", () => {
  it(`id-less merged entries are not a merged pull request (spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt")`, () => {
    const ledger = [
      { category: "merged-pull-request", source: {}, actor: { id: "1" } },
      { category: "merged-pull-request", actor: { id: "1" } },
      { category: "merged-pull-request", source: { id: 42 }, actor: { id: "1" } },
    ];
    expect(aggregateModels({ ledger, attributions: [] }).totals.mergedPullRequests).toBe(0);
    expect(aggregateLeaderboard({ ledger }).mergedPullRequests).toBe(0);
  });

  it(`identified merged entries still count once (spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt")`, () => {
    const ledger = [
      { category: "merged-pull-request", source: { id: "pr-1" }, actor: { id: "1" } },
      { category: "merged-pull-request", source: { id: "pr-1" }, actor: { id: "1" } },
      { category: "merged-pull-request", source: { id: "pr-2" }, actor: { id: "1" } },
    ];
    expect(aggregateModels({ ledger, attributions: [] }).totals.mergedPullRequests).toBe(2);
    expect(aggregateLeaderboard({ ledger }).mergedPullRequests).toBe(2);
  });
});
