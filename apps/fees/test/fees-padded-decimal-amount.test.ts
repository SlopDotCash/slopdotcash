import { describe, expect, it } from "vitest";
import { decimalAmount } from "../src/buybackDistribution/amounts.ts";
describe("padded decimal amount", () => {
  it("a padded decimal amount still names its limbs", () => {
    expect(decimalAmount(" 1234567 ")).toEqual([567, 234, 1]);
    expect(decimalAmount("1234567")).toEqual([567, 234, 1]);
    expect(decimalAmount(" ")).toBeUndefined();
    expect(decimalAmount("1.5")).toBeUndefined();
  });
});
