import { describe, expect, it } from "vitest";
import { nextBoundary } from "../src/screens/cycles/boundary.ts";
describe("nan next boundary", () => {
  it("a nan clock still names the earliest finite candidate", () => {
    expect(nextBoundary(Number.NaN, [3000, undefined, 1000])).toBe(1000);
    expect(nextBoundary(1000, [3000, 2000])).toBe(2000);
  });
});
