// spec/points/census.md, "Collection starts only for a collected project and never moves its window back"
import { describe, expect, it } from "vitest";
import { minorOrder, rewardOrder } from "../src/census/ranking.ts";

describe("minor amount order", () => {
  it("ranks by value when an amount carries leading zeros", () => {
    expect(minorOrder("00099", "100")).toBe(1);
    expect(minorOrder("100", "00099")).toBe(-1);
    expect(minorOrder("00100", "100")).toBe(0);
    expect(minorOrder("000", "0")).toBe(0);
  });

  it("keeps the ordinary order for canonical amounts", () => {
    expect(minorOrder("250", "99")).toBe(-1);
    expect(minorOrder("99", "250")).toBe(1);
    expect(rewardOrder(
      { committedMinor: "00099", monthlyCapMinor: "0", publishAtRoot: false },
      { committedMinor: "100", monthlyCapMinor: "0", publishAtRoot: true },
    )).toBe(1);
  });
});
