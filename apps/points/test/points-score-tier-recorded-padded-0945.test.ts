// spec/points/scoringPolicy.md, "A scored source records its provenance and keeps the 10-Point minimum"
import { describe, expect, it } from "vitest";
import { type ScoreTier, scoreTierBand, scoreTierThirds } from "../src/kernels/scoring/tiers.ts";
const tierOf = (tier: string): ScoreTier => tier as ScoreTier;
describe("score tier recording spelling", () => {
  it("names a padded score tier the same as an ordinary one", () => {
    expect(scoreTierThirds(tierOf(" Micro "))).toBe(1);
    expect(scoreTierThirds(tierOf("SMALL"))).toBe(3);
    expect(scoreTierThirds(tierOf(" xl "))).toBe(45);
    expect(scoreTierBand(tierOf(" Micro "))).toBe(0);
    expect(scoreTierBand(tierOf("XL"))).toBe(4);
  });
  it("still names an ordinary score tier as before", () => {
    expect(scoreTierThirds("micro")).toBe(1);
    expect(scoreTierThirds("exceptional")).toBe(75);
    expect(scoreTierThirds(tierOf(" Exceptional "))).toBe(75);
    expect(scoreTierBand("micro")).toBe(0);
    expect(scoreTierBand("exceptional")).toBe(5);
  });
});
