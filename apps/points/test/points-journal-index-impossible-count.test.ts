import { describe, expect, it } from "vitest";
import { journalIndex } from "../src/kernels/seasons.ts";
const shards = (count: number, sha256: string) => Array.from({ length: 16 }, (_, position) => ({
  path: `/data/points/${position.toString(16)}.json`, sha256, count: position === 0 ? count : 0,
}));
const index = (revisionCount: number, count: number, sha256: string) => ({
  schemaVersion: "1", ruleVersion: "slop-points-v1", generatedAt: "2026-12-16T00:00:00.000Z",
  revisionCount, shards: shards(count, sha256),
});
describe("journal index", () => {
  it("impossible shard counts and digests are not an index", () => {
    expect(() => journalIndex(index(-1, -1, "a".repeat(64)))).toThrow();
    expect(() => journalIndex(index(0, 0, "not-a-digest"))).toThrow();
  });
  it("a possible index is read as written", () => {
    expect(journalIndex(index(2, 2, "a".repeat(64))).revisionCount).toBe(2);
  });
});
