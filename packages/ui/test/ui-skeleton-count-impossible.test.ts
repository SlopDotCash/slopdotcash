import { describe, expect, it } from "vitest";
import { skeletonCountOf } from "../src/components/Skeleton.tsx";
describe("skeleton count", () => {
  it("an impossible count falls back to the shape's own", () => {
    expect(skeletonCountOf(Number.POSITIVE_INFINITY, 3)).toBe(3);
    expect(skeletonCountOf(Number.NaN, 3)).toBe(3);
    expect(skeletonCountOf(2.5, 3)).toBe(3);
    expect(skeletonCountOf(0, 3)).toBe(3);
    expect(skeletonCountOf(-2, 3)).toBe(3);
  });
  it("a whole count stands", () => {
    expect(skeletonCountOf(5, 3)).toBe(5);
    expect(skeletonCountOf(undefined, 3)).toBe(3);
  });
});
