// spec/frontend/snapshotCache.md, "A cached snapshot is fresh for 60 seconds, stale 8 hours after generation, and a failed read retries once after 400 ms unless aborted"
import { describe, expect, it } from "vitest";
import { staleFrom } from "../src/screens/cycles/boundary.ts";

describe("staleFrom generated day", () => {
  it("names a stale boundary for a day that exists, leap day included", () => {
    expect(Number.isFinite(staleFrom("2026-12-10T00:00:00.000Z"))).toBe(true);
    expect(Number.isFinite(staleFrom("2024-02-29T00:00:00.000Z"))).toBe(true);
    expect(staleFrom("2026-12-10T00:00:00.000Z") - staleFrom("2026-12-09T00:00:00.000Z")).toBe(86_400_000);
  });

  it("names no stale boundary for a day that does not exist instead of rolling into the next month", () => {
    for (const iso of ["2027-02-30T00:00:00.000Z", "2027-04-31T00:00:00.000Z", "2027-02-29T00:00:00.000Z"]) {
      expect(Number.isNaN(staleFrom(iso))).toBe(true);
    }
  });
});
