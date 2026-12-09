// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"
import { describe, expect, it } from "vitest";
import { SOURCES, loadAll } from "../src/release/record/agg.ts";

const citation =
  'spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"';

const snapshot = {
  ledger: [
    { category: "merged-pull-request", occurredAt: "2026-09-03T00:00:00.000Z" },
    { category: "merged-pull-request", occurredAt: "2026-09-20T00:00:00.000Z" },
    { category: "merged-pull-request", occurredAt: "2026-10-11T00:00:00.000Z" },
    { category: "substantive-review", occurredAt: "2026-10-02T00:00:00.000Z" },
  ],
};

describe("cycle snapshot counts keyed by month and snapshot", () => {
  it(`counts calendar activity in each cycle's own month when two months share one source snapshot (${citation})`, async () => {
    const fetched: string[] = [];
    const fetchJson = (url: string): Promise<unknown> => {
      fetched.push(url);
      if (url === SOURCES.registry) return Promise.resolve({ projects: [] });
      if (url.endsWith("/proposal.json")) {
        return Promise.resolve({ kind: "reward-allocation", sourceSnapshotSha256: "abc" });
      }
      if (url.endsWith("/source-snapshot.json")) return Promise.resolve(snapshot);
      return Promise.resolve({});
    };
    const record = await loadAll(
      fetchJson,
      {
        projects: [],
        projectSource: "registry",
        disclosures: [],
        cycles: [
          { projectId: "p", month: "2026-09", files: ["proposal.json"] },
          { projectId: "p", month: "2026-10", files: ["proposal.json"] },
        ],
      },
      {
        cycleSnapshots: {},
        fetchCycleSnapshots: true,
        fetchBytes: () => Promise.resolve(new Uint8Array()),
        leaderboard: { ledger: [{ category: "merged-pull-request", source: { id: "pr-1" } }] },
        now: new Date("2026-11-01T00:00:00.000Z"),
      },
    );
    expect(record.months.map((m) => [m.month, m.counts])).toEqual([
      ["2026-09", { merged: 3, reviews: 1, calendarMerged: 2, calendarReviews: 0 }],
      ["2026-10", { merged: 3, reviews: 1, calendarMerged: 1, calendarReviews: 1 }],
    ]);
    expect(Object.keys(record.cycleSnapshots).sort()).toEqual(["2026-09:abc", "2026-10:abc"]);
    expect(fetched.filter((url) => url.endsWith("/source-snapshot.json"))).toHaveLength(2);
  });

  it(`ignores a legacy bare-sha cache entry and refetches for the cycle month (${citation})`, async () => {
    const fetched: string[] = [];
    const fetchJson = (url: string): Promise<unknown> => {
      fetched.push(url);
      if (url === SOURCES.registry) return Promise.resolve({ projects: [] });
      if (url.endsWith("/proposal.json")) {
        return Promise.resolve({ kind: "reward-allocation", sourceSnapshotSha256: "abc" });
      }
      if (url.endsWith("/source-snapshot.json")) return Promise.resolve(snapshot);
      return Promise.resolve({});
    };
    const record = await loadAll(
      fetchJson,
      {
        projects: [],
        projectSource: "registry",
        disclosures: [],
        cycles: [{ projectId: "p", month: "2026-10", files: ["proposal.json"] }],
      },
      {
        cycleSnapshots: {
          abc: { merged: 3, reviews: 1, calendarMerged: 2, calendarReviews: 0 },
        },
        fetchCycleSnapshots: true,
        fetchBytes: () => Promise.resolve(new Uint8Array()),
        leaderboard: { ledger: [{ category: "merged-pull-request", source: { id: "pr-1" } }] },
        now: new Date("2026-11-01T00:00:00.000Z"),
      },
    );
    expect(record.months[0]?.counts).toEqual({
      merged: 3,
      reviews: 1,
      calendarMerged: 1,
      calendarReviews: 1,
    });
    expect(fetched.filter((url) => url.endsWith("/source-snapshot.json"))).toHaveLength(1);
  });
});
