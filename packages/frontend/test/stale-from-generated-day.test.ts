// spec/frontend/snapshotCache.md, "A cached snapshot is fresh for 60 seconds, stale 8 hours after generation, and a failed read retries once after 400 ms unless aborted"
import { describe, expect, it } from "vitest";
import { staleFrom } from "../src/screens/cycles/boundary.ts";

describe("snapshot generated day", () => {
  it("names a stale time after generation on a day that exists, leap day included", () => {
    expect(staleFrom("2027-01-10T00:00:00.000Z")).toBeGreaterThan(Date.parse("2027-01-10T00:00:00.000Z"));
    expect(staleFrom("2024-02-29T00:00:00.000Z")).toBeGreaterThan(Date.parse("2024-02-29T00:00:00.000Z"));
  });

  it("names no stale time for generation on a day that does not exist", () => {
    for (const iso of ["2027-02-30T00:00:00.000Z", "2027-04-31T00:00:00.000Z", "2027-02-29T00:00:00.000Z"]) expect(staleFrom(iso)).toBeNaN();
  });
});
