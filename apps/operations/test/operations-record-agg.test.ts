// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"
import { describe, expect, it } from "vitest";
import { aggregateLeaderboard, aggregateMonths, loadAll } from "../src/release/record/agg.ts";

describe("record aggregation prototype-named keys", () => {
  it('counts a ledger category named toString or __proto__ as a category, and a snapshot key with no snapshot as incomplete (spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt")', () => {
    const leaderboard = aggregateLeaderboard({
      ledger: [
        { category: "toString" },
        { category: "__proto__" },
        { category: "substantive-review" },
        { category: "merged-pull-request", source: { id: "pr-1" } },
      ],
    });
    expect(leaderboard.outcomes).toBe(4);
    expect(leaderboard.mergedPullRequests).toBe(1);
    expect(leaderboard.substantiveReviews).toBe(1);
    const cycle = {
      projectId: "demo",
      month: "2026-07",
      files: [],
      kind: "reward-allocation",
      status: "paid",
      generatedAt: "2026-08-01T00:00:00.000Z",
      approvedAt: null,
      reviewEndsAt: null,
      capUsdc: null,
      sourceSnapshotSha256: "toString",
      contributors: 0,
      actors: [],
      settlement: null,
    };
    expect(aggregateMonths([cycle], {})[0]?.counts).toBeNull();
    expect(aggregateMonths([cycle], { toString: { merged: 1, reviews: 2, calendarMerged: 1, calendarReviews: 2 } })[0]?.counts).toEqual({ merged: 1, reviews: 2, calendarMerged: 1, calendarReviews: 2 });
  });

  it('a snapshot key named toString with no snapshot reads incomplete through loadAll, and a fetched one is used (spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt")', async () => {
    const sources = { projects: [], disclosures: [], cycles: [{ projectId: "demo", month: "2026-07", files: ["proposal.json"] }] };
    const fetchJson = (url: string) => Promise.resolve(
      url.endsWith("cycles/demo/2026-07/proposal.json")
        ? { kind: "reward-allocation", status: "paid", sourceSnapshotSha256: "toString" }
        : url.endsWith("cycles/demo/2026-07/source-snapshot.json")
          ? { ledger: [{ category: "merged-pull-request", occurredAt: "2026-07-01T00:00:00.000Z" }] }
          : {},
    );
    const options = { fetchBytes: () => Promise.resolve(new Uint8Array()), leaderboard: { ledger: [{ category: "merged-pull-request", source: { id: "pr-1" } }] } };
    const missing = await loadAll(fetchJson, sources, options);
    expect(missing.months[0]?.counts).toBeNull();
    expect(Object.keys(missing.cycleSnapshots)).toEqual([]);
    const fetched = await loadAll(fetchJson, sources, { ...options, fetchCycleSnapshots: true });
    expect(fetched.months[0]?.counts).toEqual({ merged: 1, reviews: 0, calendarMerged: 1, calendarReviews: 0 });
  });
});
