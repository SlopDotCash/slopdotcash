// spec/frontend/views.md, "A cycle reminds viewers to check funding from seven days before close only for an unsettled monthly pool with a non-zero cap"; spec/frontend/snapshotCache.md, "A cached snapshot is fresh for 60 seconds, stale 8 hours after generation, and a failed read retries once after 400 ms unless aborted"
import { describe, expect, it } from "vitest";
import { boundaryReached, nextBoundary } from "../src/screens/cycles/boundary.ts";

describe("cycle boundary wake time", () => {
  it("uses the boundary when the timer fires on time", () => {
    expect(boundaryReached(1_000, 999)).toBe(1_000);
  });

  it("uses the wake time after sleep instead of the stale boundary", () => {
    const boundary = 1_000;
    const wokeAt = boundary + 3 * 86_400_000;
    expect(boundaryReached(boundary, wokeAt)).toBe(wokeAt);
    expect(nextBoundary(boundaryReached(boundary, wokeAt), [boundary])).toBeGreaterThan(wokeAt);
  });
});
