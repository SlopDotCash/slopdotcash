// spec/fees/buybackDistribution.md, "The month's distribution places every unit once or carries it to the next month"
import { describe, expect, it } from "vitest";
import { decimalAmount } from "../src/buybackDistribution/amounts.ts";
describe("buyback amount recorded padded or with leading zeros", () => {
  it("still places its units", () => {
    expect(decimalAmount(" 001234567 ")).toEqual([567, 234, 1]);
    expect(decimalAmount("000")).toEqual([0]);
    expect(decimalAmount(" 0 ")).toEqual([0]);
    expect(decimalAmount("000" + "1" + "0".repeat(38))).toEqual(decimalAmount("1" + "0".repeat(38)));
  });
  it("still places an ordinary amount and refuses an unusable one", () => {
    expect(decimalAmount("1234567")).toEqual([567, 234, 1]);
    expect(decimalAmount("0")).toEqual([0]);
    expect(decimalAmount("-1")).toBeUndefined();
    expect(decimalAmount("1.5")).toBeUndefined();
    expect(decimalAmount("1e3")).toBeUndefined();
    expect(decimalAmount("   ")).toBeUndefined();
    expect(decimalAmount("1" + "0".repeat(39))).toBeUndefined();
  });
});
