// spec/points/scoringPolicy.md, "A scored source records its provenance and keeps the 10-Point minimum"
import { describe, expect, it } from "vitest";
import { scoreTiers } from "../src/kernels/scoring/tiers.ts";

describe("scoreTiers", () => {
  it("is a frozen shared table, so one consumer cannot rewrite the tier order for the rest", () => {
    expect(Object.isFrozen(scoreTiers)).toBe(true);
    expect([...scoreTiers]).toEqual(["micro", "small", "medium", "large", "xl", "exceptional"]);
    expect(() => {
      (scoreTiers as unknown as ScoreTier[]).push("micro");
    }).toThrow(TypeError);
    expect(scoreTiers).toHaveLength(6);
  });
});

type ScoreTier = (typeof scoreTiers)[number];
