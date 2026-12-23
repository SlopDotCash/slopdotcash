// spec/frontend/views.md, "Model outcome statistics aggregate self-reported identities against accepted outcomes and never change a score"
import { describe, expect, it } from "vitest";
import { summarizeModelOutcomes } from "../src/projections/statistics.ts";
const summary = (category: string) =>
  summarizeModelOutcomes({
    attributions: [],
    ledger: [{ id: "event-1", category, occurredAt: "2026-12-10T00:00:00.000Z", source: { id: "pr-1" }, actor: { id: "1" }, points: 3 }],
  } as never);
describe("score event category recorded padded", () => {
  it("still counts a merged pull request and a substantive review", () => {
    const merged = summary(" Merged-Pull-Request ");
    expect(merged.availableMonths).toEqual(["2026-12"]);
    expect(merged.totals.openedPullRequests).toBe(1);
    expect(merged.totals.mergedPullRequests).toBe(1);
    expect(merged.totals.pullRequestPoints).toBe(3);
    expect(summary("\tSUBSTANTIVE-REVIEW\n").totals.acceptedReviews).toBe(1);
    expect(summary("merged-pull-request").totals.mergedPullRequests).toBe(1);
    expect(summary("substantive-review").totals.acceptedReviews).toBe(1);
  });
  it("still counts another category as neither", () => {
    const other = summary(" trace-doubling ");
    expect(other.totals.openedPullRequests).toBe(0);
    expect(other.totals.acceptedReviews).toBe(0);
    expect(other.totals.pullRequestPoints).toBe(0);
  });
});
