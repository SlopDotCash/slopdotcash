// spec/frontend/snapshotCache.md, "A cached snapshot is fresh for 60 seconds, stale 8 hours after generation, and a failed read retries once after 400 ms unless aborted"
import { describe, expect, it } from "vitest";
import { nextBoundary, staleFrom } from "../src/screens/cycles/boundary.ts";

describe("snapshot stale boundary day", () => {
  it("names a stale boundary after an ordinary or leap-day generation time", () => {
    expect(staleFrom("2026-12-01T00:00:00.000Z")).toBeGreaterThan(Date.parse("2026-12-01T00:00:00.000Z"));
    expect(staleFrom("2024-02-29T00:00:00.000Z")).toBeGreaterThan(Date.parse("2024-02-29T00:00:00.000Z"));
  });

  it("names no stale boundary for a generation time on a day that does not exist", () => {
    for (const iso of ["2027-02-30T00:00:00.000Z", "2027-04-31T12:00:00.000Z", "2027-02-29T00:00:00.000Z", "not-a-date"]) {
      expect(staleFrom(iso)).toBeNaN();
    }
    const now = Date.parse("2027-03-03T00:00:00.000Z");
    expect(nextBoundary(now, [staleFrom("2027-02-30T00:00:00.000Z")])).toBe(Date.parse("2027-03-04T00:00:00.000Z"));
  });
});
