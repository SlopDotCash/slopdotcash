// spec/frontend/snapshotCache.md, "A cached snapshot is fresh for 60 seconds, stale 8 hours after generation, and a failed read retries once after 400 ms unless aborted"
import { describe, expect, it } from "vitest";
import { nextBoundary, staleFrom } from "../src/screens/cycles/boundary.ts";

describe("cycle snapshot staleness", () => {
  it("an unreadable generation time is already stale instead of never stale", () => {
    expect(staleFrom("not-a-date")).toBe(0);
    expect(staleFrom("")).toBe(0);
  });

  it("a readable generation time goes stale after it was generated", () => {
    const generatedAt = "2026-12-19T00:00:00.000Z";
    expect(staleFrom(generatedAt)).toBeGreaterThan(Date.parse(generatedAt));
    expect(nextBoundary(Date.parse(generatedAt), [staleFrom(generatedAt)])).toBe(staleFrom(generatedAt));
  });
});
