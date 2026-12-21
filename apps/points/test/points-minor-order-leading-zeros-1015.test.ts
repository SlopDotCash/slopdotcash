// spec/points/census.md, "Collection starts only for a collected project and never moves its window back"
import { describe, expect, it } from "vitest";
import { minorOrder, rewardOrder } from "../src/census/ranking.ts";

describe("census minor ordering", () => {
  it("orders minor amounts by value, not leading zeros", () => {
    expect(minorOrder("007", "99")).toBe(1);
    expect(minorOrder("099", "7")).toBe(-1);
    expect(minorOrder("010", "10")).toBe(0);
    expect(minorOrder(" 42 ", "42")).toBe(0);
    expect(
      rewardOrder(
        { committedMinor: "007", monthlyCapMinor: "0", publishAtRoot: false },
        { committedMinor: "99", monthlyCapMinor: "0", publishAtRoot: false },
      ),
    ).toBe(1);
  });
});
