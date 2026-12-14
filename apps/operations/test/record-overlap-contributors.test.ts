// spec/frontend/recordPages.md, "Story: Read the public record and published payout receipts without mistaking failure for an empty record"
import { describe, expect, it } from "vitest";
import { aggregateMonths, type CycleSummary } from "../src/release/record/agg.ts";

const citation = 'spec/frontend/recordPages.md, "Story: Read the public record and published payout receipts without mistaking failure for an empty record"';

const pool = (projectId: string, actors: string[]): CycleSummary => ({
  projectId,
  month: "2026-11",
  files: [],
  kind: "reward-allocation",
  status: "approved",
  generatedAt: "2026-12-01T00:00:00Z",
  approvedAt: null,
  reviewEndsAt: null,
  capUsdc: null,
  sourceSnapshotSha256: "",
  contributors: actors.length,
  actors,
  settlement: null,
});

describe("Record month overlapping contributors", () => {
  it(`counts a person in three pools once (${citation})`, () => {
    const [month] = aggregateMonths(
      [pool("a", ["alice", "bob"]), pool("b", ["alice", "carol"]), pool("c", ["alice", "dave"])],
      {},
    );
    expect(month?.uniqueContributors).toBe(4);
    expect(month?.overlappingContributors).toBe(1);
  });

  it(`does not count a repeat inside one pool as appearing in more than one pool (${citation})`, () => {
    const [month] = aggregateMonths([pool("a", ["alice", "alice", "bob"]), pool("b", ["carol"])], {});
    expect(month?.uniqueContributors).toBe(3);
    expect(month?.overlappingContributors).toBe(0);
  });
});
