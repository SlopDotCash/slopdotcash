// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"
import { describe, expect, it } from "vitest";
import { aggregateLeaderboard } from "../src/release/record/agg.ts";

const citation = 'spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"';
const merged = (source: unknown) => ({ category: "merged-pull-request", source });

describe("leaderboard merged source aggregate", () => {
  it(`counts a named merged source once (${citation})`, () => {
    const r = aggregateLeaderboard({ ledger: [merged({ id: "repo#1" }), merged({ id: " repo#1 " })] });
    expect(r.mergedPullRequests).toBe(1);
    expect(r.outcomes).toBe(1);
  });

  it(`does not count a merged entry with no source id as a merged pull request (${citation})`, () => {
    const r = aggregateLeaderboard({
      ledger: [merged(undefined), merged({}), merged({ id: "" }), merged({ id: "   " }), merged({ id: 7 })],
    });
    expect(r.mergedPullRequests).toBe(0);
    expect(r.outcomes).toBe(0);
  });
});
