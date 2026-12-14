// spec/points/scoringPolicy.md, "A scored source records its provenance and keeps the 10-Point minimum"
import { describe, expect, it } from "vitest";
import { reviewTierThirds, scoreTierBand, scoreTierThirds, valueTierBand, valueTierThirds } from "../src/kernels/scoring/tiers.ts";

describe("score tiers", () => {
  it("reads an unknown tier as no tier instead of the highest tier", () => {
    const bogus = "bogus" as never;
    expect(scoreTierThirds(bogus)).toBe(0);
    expect(valueTierThirds(bogus)).toBe(0);
    expect(reviewTierThirds(bogus)).toBe(0);
    expect(scoreTierBand(bogus)).toBe(0);
    expect(valueTierBand(bogus)).toBe(0);
    expect(scoreTierThirds("exceptional")).toBe(75);
    expect(reviewTierThirds("specialist")).toBe(24);
  });
});
