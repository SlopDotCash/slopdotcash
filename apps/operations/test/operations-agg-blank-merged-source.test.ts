import { describe, expect, it } from "vitest";
import { aggregateLeaderboard, aggregateModels } from "../src/release/record/agg.ts";
describe("record aggregation blank merged source", () => {
  it("a merged entry naming no source is not a merged pull request", () => {
    const ledger = [
      { category: "merged-pull-request", source: { id: "" }, actor: { id: "a" } },
      { category: "merged-pull-request", actor: { id: "a" } },
      { category: "merged-pull-request", source: { id: "pr-1" }, actor: { id: "a" } },
    ];
    expect(aggregateModels({ ledger, attributions: [] }).totals.mergedPullRequests).toBe(1);
    expect(aggregateLeaderboard({ ledger }).mergedPullRequests).toBe(1);
  });
});
