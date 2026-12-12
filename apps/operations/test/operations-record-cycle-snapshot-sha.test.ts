// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"
import { describe, expect, it } from "vitest";
import { aggregateCycle, aggregateMonths } from "../src/release/record/agg.ts";

const citation = 'spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"';

describe("Release record cycle snapshot sha", () => {
  it(`counts one snapshot once however its sha is padded (${citation})`, () => {
    const sha = "a".repeat(64);
    const cycle = (projectId: string, sourceSnapshotSha256: string) =>
      aggregateCycle(projectId, "2026-11", ["proposal.json"], {
        "proposal.json": { kind: "reward-allocation", allocations: [], sourceSnapshotSha256 },
      });
    const plain = cycle("slop", sha);
    const padded = cycle("eliza", `  ${sha}  `);
    expect(padded.sourceSnapshotSha256).toBe(sha);
    const months = aggregateMonths([plain, padded], {
      [sha]: { merged: 10, reviews: 4, calendarMerged: 10, calendarReviews: 4 },
    });
    expect(months[0]?.counts).toEqual({ merged: 10, reviews: 4, calendarMerged: 10, calendarReviews: 4 });
  });

  it(`publishes no snapshot sha for a whitespace-only value (${citation})`, () => {
    const result = aggregateCycle("slop", "2026-11", ["proposal.json"], {
      "proposal.json": { kind: "reward-allocation", allocations: [], sourceSnapshotSha256: "   " },
    });
    expect(result.sourceSnapshotSha256).toBe("");
  });
});
