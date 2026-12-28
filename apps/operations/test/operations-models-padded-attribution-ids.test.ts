// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"
import { describe, expect, it } from "vitest";
import { aggregateModels } from "../src/release/record/agg.ts";

const citation = 'spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"';

describe("model attribution aggregate", () => {
  it(`matches a padded attribution to its ledger entry (${citation})`, () => {
    const r = aggregateModels({
      attributions: [
        {
          provider: "meta",
          model: "muse-spark",
          sourceId: " review#1 ",
          artifactId: " repo#1 ",
          actor: { id: " alice " },
          run: { client: "muse" },
        },
        { provider: "meta", model: "muse-spark", sourceId: "  ", artifactId: "", actor: { id: "   " } },
      ],
      ledger: [
        { category: "merged-pull-request", source: { id: "repo#1" }, actor: { id: "alice" } },
        { category: "substantive-review", source: { id: "review#1" }, actor: { id: "alice" } },
      ],
    });
    expect(r.totals.mergedPullRequestsWithModel).toBe(1);
    expect(r.totals.mergedPullRequestsWithSignedRun).toBe(1);
    expect(r.totals.acceptedReviewsWithModel).toBe(1);
    expect(r.totals.declaringContributors).toBe(1);
    expect(r.top[0]?.contributors).toBe(1);
    expect(r.top[0]?.mergedPullRequests).toBe(1);
    expect(r.top[0]?.acceptedReviews).toBe(1);
  });
});
