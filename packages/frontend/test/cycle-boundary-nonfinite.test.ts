// spec/frontend/views.md, "A cycle reminds viewers to check funding from seven days before close only for an unsettled monthly pool with a non-zero cap"
import { describe, expect, it } from "vitest";
import { nextBoundary } from "../src/screens/cycles/boundary.ts";

describe("nextBoundary", () => {
  it("a non-finite now still yields a finite boundary", () => {
    expect(nextBoundary(Number.NaN, [1000])).toBe(1000);
    expect(nextBoundary(Number.POSITIVE_INFINITY, [1000])).toBe(1000);
    expect(nextBoundary(Number.NaN, [])).toBe(86_400_000);
  });

  it("finite times keep the soonest candidate or midnight", () => {
    expect(nextBoundary(1000, [2000, 1500])).toBe(1500);
    expect(nextBoundary(1000, [500])).toBe(86_400_000);
    expect(nextBoundary(1000, [Number.NaN, Number.POSITIVE_INFINITY])).toBe(86_400_000);
  });
});
