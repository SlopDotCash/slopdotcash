// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"
import { describe, expect, it } from "vitest";
import { aggregateCycle, aggregateMonths } from "../src/release/record/agg.ts";

const citation = 'spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"';

describe(`record aggregation snapshot keys (${citation})`, () => {
  it("a snapshot key named like an Object prototype member is a missing snapshot, not its counts", () => {
    for (const key of ["constructor", "__proto__", "toString"]) {
      const cycle = aggregateCycle("alpha", "2026-12", [], {
        "proposal.json": { kind: "reward-allocation", status: "open", sourceSnapshotSha256: key, allocations: [] },
      });
      expect(aggregateMonths([cycle], {})[0]?.counts).toBeNull();
    }
  });

  it("a real snapshot under an ordinary key still counts", () => {
    const cycle = aggregateCycle("alpha", "2026-12", [], {
      "proposal.json": { kind: "reward-allocation", status: "open", sourceSnapshotSha256: "abc123", allocations: [] },
    });
    const snaps = { abc123: { merged: 3, reviews: 2, calendarMerged: 1, calendarReviews: 1 } };
    expect(aggregateMonths([cycle], snaps)[0]?.counts).toEqual({ merged: 3, reviews: 2, calendarMerged: 1, calendarReviews: 1 });
  });
});
