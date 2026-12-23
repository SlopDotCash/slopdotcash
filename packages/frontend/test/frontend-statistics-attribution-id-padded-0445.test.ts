// spec/frontend/views.md, "Model outcome statistics aggregate self-reported identities against accepted outcomes and never change a score"
import { describe, expect, it } from "vitest";
import { summarizeModelOutcomes } from "../src/projections/statistics.ts";
const summary = (category: string, sourceId: string, artifactId: string, eventSource: string) =>
  summarizeModelOutcomes({
    attributions: [{ provider: "meta", model: "muse-spark-1.3", client: "muse", actor: { id: "1" }, sourceId, artifactId, run: null }],
    ledger: [{ id: "event-1", category, occurredAt: "2026-12-10T00:00:00.000Z", source: { id: eventSource }, actor: { id: "1" }, points: 3 }],
  } as never);
describe("model attribution ids recorded padded", () => {
  it("still credits the merged pull request and the review it declared", () => {
    const merged = summary("merged-pull-request", "review-1", " pr-1 ", "pr-1");
    expect(merged.totals.pullRequestPointsWithModel).toBe(3);
    expect(merged.totals.openedPullRequestsWithModel).toBe(1);
    expect(merged.models[0]?.pullRequestPoints).toBe(3);
    expect(summary("merged-pull-request", "review-1", "pr-1", "pr-1").totals.pullRequestPointsWithModel).toBe(3);
    const review = summary("substantive-review", "\treview-1\n", "other", "review-1");
    expect(review.totals.acceptedReviewsWithModel).toBe(1);
    expect(review.models[0]?.acceptedReviews).toBe(1);
  });
  it("still credits nothing for an attribution naming another artifact", () => {
    const other = summary("merged-pull-request", "review-1", " pr-999 ", "pr-1");
    expect(other.totals.pullRequestPointsWithModel).toBe(0);
    expect(other.models[0]?.pullRequestPoints).toBe(0);
  });
});
