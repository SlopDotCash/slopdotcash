// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"
import { describe, expect, it } from "vitest";
import { aggregateLeaderboard } from "../src/release/record/agg.ts";

const citation = 'spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"';

describe("Release record leaderboard ledger", () => {
  it(`counts a padded ledger category as the category it names (${citation})`, () => {
    const result = aggregateLeaderboard({
      generatedAt: " 2026-12-13T00:00:00.000Z ",
      ruleVersion: " v2 ",
      ledger: [
        { category: " merged-pull-request ", source: { id: " 1 " } },
        { category: "merged-pull-request", source: { id: "1" } },
        { category: "merged-pull-request", source: { id: "  " } },
        { category: " trace-doubling " },
        { category: " substantive-review " },
        { category: "  " },
        { category: "evaluated-contribution" },
      ],
    });
    expect(result.generatedAt).toBe("2026-12-13T00:00:00.000Z");
    expect(result.ruleVersion).toBe("v2");
    expect(result.mergedPullRequests).toBe(1);
    expect(result.substantiveReviews).toBe(1);
    expect(result.evaluatedContributions).toBe(1);
    expect(result.outcomes).toBe(3);
  });
});
