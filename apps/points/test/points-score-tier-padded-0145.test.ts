// spec/points/scoringPolicy.md, "A scored source records its provenance and keeps the 10-Point minimum"
import { describe, expect, it } from "vitest";
import { reviewTierPoints, reviewTierThirds, scoreTierBand, scoreTierThirds, valueTierBand, valueTierThirds } from "../src/kernels/scoring/tiers.ts";

describe("score tier recording spelling", () => {
  it("earns a padded score tier the same as an ordinary one", () => {
    expect(scoreTierThirds(" Micro " as never)).toBe(scoreTierThirds("micro"));
    expect(valueTierThirds(" None " as never)).toBe(0);
    expect(reviewTierThirds(" Triage " as never)).toBe(reviewTierThirds("triage"));
    expect(reviewTierPoints(" Deep " as never)).toBe(reviewTierPoints("deep"));
    expect(scoreTierBand(" Large " as never)).toBe(scoreTierBand("large"));
    expect(valueTierBand(" Small " as never)).toBe(valueTierBand("small"));
  });

  it("still earns an ordinary score tier as before", () => {
    expect(scoreTierThirds("micro")).toBe(1);
    expect(scoreTierThirds("exceptional")).toBe(75);
    expect(valueTierThirds("none")).toBe(0);
    expect(reviewTierThirds("specialist")).toBe(24);
    expect(scoreTierBand("exceptional")).toBe(5);
  });
});
