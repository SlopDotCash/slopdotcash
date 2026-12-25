// spec/points/scoringPolicy.md, "A scored source records its provenance and keeps the 10-Point minimum"
import { describe, expect, it } from "vitest";
import { reviewTierThirds, scoreTierBand, scoreTierThirds, valueTierBand, valueTierThirds } from "../src/kernels/scoring/tiers.ts";

describe("tier spelling reading", () => {
  it("reads a tier recorded in capitals or padded as that tier", () => {
    expect(scoreTierThirds(" Micro " as never)).toBe(1);
    expect(scoreTierThirds("XL" as never)).toBe(45);
    expect(valueTierThirds(" None " as never)).toBe(0);
    expect(reviewTierThirds(" Deep " as never)).toBe(9);
    expect(scoreTierBand(" Large " as never)).toBe(3);
    expect(valueTierBand(" Small " as never)).toBe(1);
    expect(scoreTierThirds("exceptional")).toBe(75);
    expect(scoreTierThirds("bogus" as never)).toBe(75);
  });
});
