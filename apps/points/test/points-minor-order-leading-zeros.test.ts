import { describe, expect, it } from "vitest";
import { minorOrder, rewardOrder } from "../src/census/ranking.ts";

describe("minorOrder leading zeros", () => {
  it("orders by value, not padded length", () => {
    expect(minorOrder("001", "99")).toBe(1);
    expect(minorOrder("0100", "99")).toBe(-1);
    expect(minorOrder("007", "7")).toBe(0);
    expect(minorOrder("0", "000")).toBe(0);
    expect(minorOrder("100", "99")).toBe(-1);
    const a = { committedMinor: "001", monthlyCapMinor: "5", publishAtRoot: false };
    const b = { committedMinor: "99", monthlyCapMinor: "5", publishAtRoot: false };
    expect(rewardOrder(a, b)).toBe(1);
  });
});
