// spec/points/seasons.md, "A season is a span of whole UTC months with a theme and the projects that opted in"
import { describe, expect, it } from "vitest";
import { journalIndex } from "../src/kernels/seasons.ts";

const index = (counts: ReadonlyArray<number>, revisionCount: number) => ({
  schemaVersion: "1",
  ruleVersion: "slop-points-v1",
  generatedAt: "2026-01-01T00:00:00.000Z",
  revisionCount,
  shards: counts.map((count, position) => ({ path: `/data/points/${position.toString(16)}.json`, sha256: "a".repeat(64), count })),
});
const whole = Array.from({ length: 16 }, (_, position) => (position === 0 ? 1 : 0));
const negative = Array.from({ length: 16 }, (_, position) => (position === 0 ? -1 : position === 1 ? 2 : 0));

describe("journal index", () => {
  it("reads no journal index naming a negative count", () => {
    expect(journalIndex(index(whole, 1)).revisionCount).toBe(1);
    expect(() => journalIndex(index(negative, 1))).toThrow(RangeError);
    expect(() => journalIndex(index(whole, -1))).toThrow(RangeError);
  });
});
