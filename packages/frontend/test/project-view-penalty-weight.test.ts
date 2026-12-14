// spec/points/penalties.md, "Standing is the month's accepted-work credits minus active debits, never below zero, whatever the order"
import { describe, expect, it } from "vitest";
import { penaltyAdjustedWeight } from "../src/projections/projectView.ts";

describe("project view penalty weight", () => {
  it("a penalty against zero earned points weighs zero instead of dividing by zero (spec/points/penalties.md, \"Standing is the month's accepted-work credits minus active debits, never below zero, whatever the order\")", () => {
    expect(penaltyAdjustedWeight(1_000n, 0, 1)).toBe(0n);
    expect(penaltyAdjustedWeight(0n, 0, 3)).toBe(0n);
  });

  it("a penalty at or above the earned points floors the weight at zero, never negative", () => {
    expect(penaltyAdjustedWeight(1_000n, 2, 5)).toBe(0n);
    expect(penaltyAdjustedWeight(1_000n, 5, 5)).toBe(0n);
  });

  it("no penalty and a partial penalty keep the previous weights", () => {
    expect(penaltyAdjustedWeight(1_000n, 0, 0)).toBe(1_000n);
    expect(penaltyAdjustedWeight(1_000n, 10, 0)).toBe(1_000n);
    expect(penaltyAdjustedWeight(1_000n, 10, 3)).toBe(700n);
    expect(penaltyAdjustedWeight(999n, 3, 1)).toBe(666n);
  });
});
