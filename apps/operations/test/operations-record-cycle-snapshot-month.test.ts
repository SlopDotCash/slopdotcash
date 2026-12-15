// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"
import { describe, expect, it } from "vitest";
import { loadAll } from "../src/release/record/agg.ts";

const citation =
  'spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"';

describe(`record cycle snapshot counts (${citation})`, () => {
  it("counts calendar outcomes per month when two cycles share one source snapshot", async () => {
    const sha = "a".repeat(64);
    const snapshot = {
      ledger: [
        { category: "merged-pull-request", occurredAt: "2026-11-03T00:00:00Z" },
        { category: "merged-pull-request", occurredAt: "2026-11-20T00:00:00Z" },
        { category: "merged-pull-request", occurredAt: "2026-12-02T00:00:00Z" },
        { category: "substantive-review", occurredAt: "2026-12-05T00:00:00Z" },
      ],
    };
    const proposal = {
      kind: "reward-allocation",
      status: "approved",
      sourceSnapshotSha256: sha,
      allocations: [],
    };
    const fetchJson = async (url: string) => {
      if (url.endsWith("source-snapshot.json")) return snapshot;
      if (url.endsWith("proposal.json")) return proposal;
      if (url.includes("/api/v1/projects")) return { projects: [] };
      return {};
    };
    const record = await loadAll(
      fetchJson,
      {
        projects: [],
        projectSource: "registry",
        disclosures: [],
        cycles: [
          { projectId: "alpha", month: "2026-11", files: ["proposal.json"] },
          { projectId: "beta", month: "2026-12", files: ["proposal.json"] },
        ],
      },
      {
        fetchCycleSnapshots: true,
        fetchBytes: async () => new Uint8Array(),
        leaderboard: {
          ledger: [{ category: "merged-pull-request", source: { id: "x" } }],
        },
        now: new Date("2027-01-10T00:00:00Z"),
      },
    );
    expect(record.months.map((month) => [month.month, month.counts])).toEqual([
      [
        "2026-11",
        { merged: 3, reviews: 1, calendarMerged: 2, calendarReviews: 0 },
      ],
      [
        "2026-12",
        { merged: 3, reviews: 1, calendarMerged: 1, calendarReviews: 1 },
      ],
    ]);
    expect(Object.keys(record.cycleSnapshots).sort()).toEqual([
      `2026-11:${sha}`,
      `2026-12:${sha}`,
    ]);
  });
});
