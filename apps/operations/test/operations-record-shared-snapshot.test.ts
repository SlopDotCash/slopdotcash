// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"
import { describe, expect, it } from "vitest";
import { aggregateMonths, type CycleSummary } from "../src/release/record/agg.ts";

const cycle = (month: string): CycleSummary => ({
  projectId: "p", month, files: [], kind: "reward-allocation", status: "open",
  generatedAt: "", approvedAt: null, reviewEndsAt: null, capUsdc: null,
  sourceSnapshotSha256: "abc", contributors: 0, actors: [], settlement: null,
});

describe("aggregateMonths shared snapshot", () => {
  it("reads calendar counts for each month when cycles share one snapshot sha", () => {
    const months = aggregateMonths([cycle("2026-07"), cycle("2026-08")], {
      "abc|2026-07": { merged: 14, reviews: 3, calendarMerged: 5, calendarReviews: 1 },
      "abc|2026-08": { merged: 14, reviews: 3, calendarMerged: 9, calendarReviews: 2 },
    });
    expect(months.map((m) => m.counts?.calendarMerged)).toEqual([5, 9]);
    expect(months.map((m) => m.counts?.calendarReviews)).toEqual([1, 2]);
  });
});
