import { describe, expect, it } from "vitest";
import { reviewTierThirds, scoreTierThirds, valueTierBand, valueTierThirds } from "../src/kernels/scoring/tiers.ts";
describe("tier value", () => {
  it("an unknown tier weighs nothing", () => {
    expect(scoreTierThirds("huge" as never)).toBe(0);
    expect(valueTierThirds("huge" as never)).toBe(0);
    expect(reviewTierThirds("huge" as never)).toBe(0);
    expect(valueTierBand("huge" as never)).toBe(0);
  });
  it("a known tier keeps its value", () => {
    expect(scoreTierThirds("exceptional")).toBe(75);
    expect(valueTierThirds("xl")).toBe(45);
    expect(reviewTierThirds("specialist")).toBe(24);
    expect(valueTierBand("exceptional")).toBe(5);
  });
});
