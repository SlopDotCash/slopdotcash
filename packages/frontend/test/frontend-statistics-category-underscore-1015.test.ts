import { describe, expect, it } from "vitest";
import { summarizeModelOutcomes } from "../src/projections/statistics.ts";

const summary = (category: string) =>
  summarizeModelOutcomes({
    attributions: [],
    ledger: [{ id: "event-1", category, occurredAt: "2026-12-10T00:00:00.000Z", source: { id: "pr-1" }, actor: { id: "1" }, points: 3 }],
  } as never);

describe("a score category recorded with underscores", () => {
  it("still counts in outcome statistics", () => {
    const merged = summary("merged_pull_request");
    expect(merged.availableMonths).toEqual(["2026-12"]);
    expect(merged.totals.openedPullRequests).toBe(1);
    expect(merged.totals.mergedPullRequests).toBe(1);
    expect(merged.totals.pullRequestPoints).toBe(3);
    expect(summary("substantive_review").totals.acceptedReviews).toBe(1);
    expect(summary("merged-pull-request").totals.mergedPullRequests).toBe(1);
    expect(summary("substantive-review").totals.acceptedReviews).toBe(1);
  });
  it("still counts another category as neither", () => {
    const other = summary("trace_doubling");
    expect(other.totals.openedPullRequests).toBe(0);
    expect(other.totals.acceptedReviews).toBe(0);
    expect(other.totals.pullRequestPoints).toBe(0);
  });
});
