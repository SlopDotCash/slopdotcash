// spec/fees/buybackDistribution.md, "The month's distribution places every unit once or carries it to the next month"
import { describe, expect, it } from "vitest";
import { decimalAmount } from "../src/buybackDistribution/amounts.ts";

describe("distribution amount reading", () => {
  it("reads a padded distribution amount as that amount", () => {
    expect(decimalAmount(" 1234 ")).toEqual([234, 1]);
    expect(decimalAmount(" 0 ")).toEqual([0]);
    expect(decimalAmount(" 01 ")).toBeUndefined();
    expect(decimalAmount(" 12 34 ")).toBeUndefined();
    expect(decimalAmount("   ")).toBeUndefined();
  });
});
