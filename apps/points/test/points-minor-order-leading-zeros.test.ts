// spec/points/census.md, "Collection starts only for a collected project and never moves its window back"
import { describe, expect, it } from "vitest";
import { minorOrder } from "../src/census/ranking.ts";

describe("minorOrder", () => {
  it("orders larger minor amounts first", () => {
    expect(minorOrder("100", "99")).toBe(-1);
    expect(minorOrder("99", "100")).toBe(1);
    expect(minorOrder("99", "99")).toBe(0);
  });

  it("does not rank by padded or malformed length", () => {
    expect(minorOrder("001", "99")).toBe(1);
    expect(minorOrder("099", "99")).toBe(0);
    expect(minorOrder("-5", "1")).toBe(1);
    expect(minorOrder("1", "-5")).toBe(-1);
  });
});
