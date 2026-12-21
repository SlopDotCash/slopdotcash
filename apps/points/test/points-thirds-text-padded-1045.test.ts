// spec/points/scoringPolicy.md, "A scored source records its provenance and keeps the 10-Point minimum"
import { describe, expect, it } from "vitest";
import { pointsOfThirdsText } from "../src/client/units/scoreUnits.ts";

describe("thirds text reading", () => {
  it("reads a padded thirds amount as that amount", () => {
    expect(pointsOfThirdsText(" 1.5 ")).toBe(15);
    expect(pointsOfThirdsText(" 2 ")).toBe(20);
    expect(pointsOfThirdsText(" 01.5 ")).toBeNull();
    expect(pointsOfThirdsText(" 1.0 ")).toBeNull();
    expect(pointsOfThirdsText("   ")).toBeNull();
  });
});
