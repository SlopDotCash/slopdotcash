// spec/points/scoringPolicy.md, "A scored source records its provenance and keeps the 10-Point minimum"
import { describe, expect, it } from "vitest";
import { scoreTiers } from "../src/kernels/scoring/tiers.ts";

describe("scoreTiers immutability", () => {
  it("cannot be rewritten by a caller", () => {
    expect(Object.isFrozen(scoreTiers)).toBe(true);
    expect(scoreTiers).toEqual(["micro", "small", "medium", "large", "xl", "exceptional"]);
  });
});
