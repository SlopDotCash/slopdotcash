// spec/points/scoringPolicy.md, "A scored source records its provenance and keeps the 10-Point minimum"
import { describe, expect, it } from "vitest";
import { reviewTierPoints, reviewTierThirds, scoreTierBand, scoreTierThirds, valueTierBand, valueTierThirds } from "../src/kernels/scoring/tiers.ts";

describe("score tier recording spelling", () => {
  it("names a padded score tier the same as an ordinary one", () => {
    expect(scoreTierThirds(" Micro " as never)).toBe(1);
    expect(valueTierThirds(" None " as never)).toBe(0);
    expect(reviewTierThirds(" None " as never)).toBe(0);
    expect(scoreTierBand(" Micro " as never)).toBe(0);
    expect(valueTierBand(" None " as never)).toBe(0);
    expect(reviewTierPoints(" Standard " as never)).toBe(30);
  });

  it("still names an ordinary score tier as before", () => {
    expect(scoreTierThirds("micro")).toBe(1);
    expect(scoreTierThirds("exceptional")).toBe(75);
    expect(valueTierThirds("none")).toBe(0);
    expect(reviewTierThirds("specialist")).toBe(24);
    expect(scoreTierBand("exceptional")).toBe(5);
  });
});
