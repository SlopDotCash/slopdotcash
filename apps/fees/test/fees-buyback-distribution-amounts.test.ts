// spec/settlement/money.md, "Contract amounts stay inside the unsigned integer range of their network"
import { describe, expect, it } from "vitest";
import { decimalAmount } from "../src/buybackDistribution/amounts.ts";

describe("decimalAmount", () => {
  it("reads an amount at the u128 maximum", () => {
    expect(decimalAmount("340282366920938463463374607431768211455")).toEqual([
      455, 211, 768, 431, 607, 374, 463, 463, 938, 920, 366, 282, 340,
    ]);
    expect(decimalAmount("0")).toEqual([0]);
  });

  it("refuses an amount past the u128 maximum", () => {
    expect(decimalAmount("340282366920938463463374607431768211456")).toBeUndefined();
    expect(decimalAmount("999999999999999999999999999999999999999")).toBeUndefined();
  });
});
