// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"
import { describe, expect, it } from "vitest";
import { aggregateLeaderboard } from "../src/release/record/agg.ts";

const citation = 'spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"';

describe(`record aggregation ledger categories (${citation})`, () => {
  it("counts a category named like an Object prototype member as an ordinary category", () => {
    for (const category of ["constructor", "__proto__", "toString"]) {
      const ledger = [{ category }, { category }, { category: "substantive-review" }];
      const result = aggregateLeaderboard({ ledger });
      expect(result.outcomes).toBe(3);
      expect(result.substantiveReviews).toBe(1);
    }
  });
});
