// spec/points/scoringPolicy.md, "A scored source records its provenance and keeps the 10-Point minimum"
import { describe, expect, it } from "vitest";
import { reviewTierThirds, scoreTierBand, scoreTierThirds, valueTierBand, valueTierThirds } from "../src/kernels/scoring/tiers.ts";

describe("tier name spelling", () => {
  it("a cased or padded tier reads as itself, not the exceptional maximum", () => {
    expect(scoreTierThirds(" Micro " as never)).toBe(1);
    expect(valueTierThirds("NONE" as never)).toBe(0);
    expect(valueTierThirds(" small " as never)).toBe(3);
    expect(reviewTierThirds(" Triage " as never)).toBe(1);
    expect(reviewTierThirds("none" as never)).toBe(0);
  });

  it("bands read the same spelling and canonical tiers are unchanged", () => {
    expect(scoreTierBand("XL" as never)).toBe(4);
    expect(valueTierBand("None" as never)).toBe(0);
    expect(scoreTierThirds("exceptional")).toBe(75);
    expect(scoreTierBand("micro")).toBe(0);
  });
});
