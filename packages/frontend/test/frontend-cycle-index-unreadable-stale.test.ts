// spec/frontend/snapshotCache.md, "A cached snapshot is fresh for 60 seconds, stale 8 hours after generation, and a failed read retries once after 400 ms unless aborted"
import { describe, expect, it } from "vitest";
import { indexStale } from "../src/screens/cycles/CycleArchivePage.tsx";
describe("cycle index unreadable stale", () => {
  it("an unreadable generation time reads as stale", () => {
    const now = Date.parse("2026-12-16T00:00:00.000Z");
    expect(indexStale({ generatedAt: "soon" }, now)).toBe(true);
    expect(indexStale({ generatedAt: "2026-12-16T00:00:00.000Z" }, Number.NaN)).toBe(true);
  });
  it("a fresh index still reads as fresh", () => {
    const now = Date.parse("2026-12-16T00:00:00.000Z");
    expect(indexStale({ generatedAt: "2026-12-16T00:00:00.000Z" }, now)).toBe(false);
    expect(indexStale({ generatedAt: "2026-12-01T00:00:00.000Z" }, now)).toBe(true);
  });
});
