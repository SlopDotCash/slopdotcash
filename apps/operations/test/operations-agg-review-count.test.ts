// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"
import { describe, expect, it } from "vitest";
import { aggregateLeaderboard, aggregateModels } from "../src/release/record/agg.ts";

describe('review ledger counts (spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt")', () => {
  it("counts a repeated or id-less substantive review once at most, per reviewer", () => {
    const lb = {
      generatedAt: "2026-12-13T00:00:00.000Z",
      ruleVersion: "v2",
      window: { days: 35 },
      repositories: [],
      leaders: [{ actorId: "1" }, { actorId: "2" }],
      ledger: [
        { category: "substantive-review", source: { id: "rev-1" }, actor: { id: "1" } },
        { category: "substantive-review", source: { id: "rev-1" }, actor: { id: "1" } },
        { category: "substantive-review", source: { id: "rev-1" }, actor: { id: "2" } },
        { category: "substantive-review", source: { id: "" }, actor: { id: "1" } },
        { category: "substantive-review", actor: { id: "2" } },
        { category: "merged-pull-request", source: { id: "pr-1" }, actor: { id: "1" } },
      ],
      attributions: [
        { provider: "anthropic", model: "claude-sonnet-4-5", sourceId: "rev-1", artifactId: "rev-1", actor: { id: "1" } },
      ],
    };
    const models = aggregateModels(lb);
    expect(models.totals.acceptedReviews).toBe(2);
    expect(models.totals.acceptedReviewsWithModel).toBe(1);
    expect(models.top[0]?.acceptedReviews).toBe(1);
    const leaderboard = aggregateLeaderboard(lb);
    expect(leaderboard.substantiveReviews).toBe(2);
    expect(leaderboard.outcomes).toBe(3);
  });
});
