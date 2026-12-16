import { describe, expect, it } from "vitest";
import { sortedByTime } from "../src/testing/github/world.ts";
describe("sorted by time offset", () => {
  it("orders instants, not their spellings", () => {
    const rows = [
      { id: 2, createdAt: "2026-01-01T01:00:00.000Z" },
      { id: 1, createdAt: "2026-01-01T02:00:00+02:00" },
    ];
    expect(sortedByTime(rows).map((row) => row.id)).toEqual([1, 2]);
  });
});
