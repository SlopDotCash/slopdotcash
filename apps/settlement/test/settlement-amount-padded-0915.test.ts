// spec/settlement/money.md, "Contract amounts stay inside the unsigned integer range of their network"
import { describe, expect, it } from "vitest";
import { parseBaseUnits, parseDecimalAmount, parseNativeCostLimit } from "../src/kernels/amounts.ts";

describe("amount parsing", () => {
  it("reads a padded amount as its value", () => {
    expect(parseBaseUnits(" 123 ")).toBe(123n);
    expect(parseBaseUnits(" 01 ")).toBeUndefined();
    expect(parseNativeCostLimit(" 21000 ")).toBe(21000n);
    expect(parseDecimalAmount({ text: " 1.5 ", decimals: 6 })).toEqual({ kind: "Parsed", amount: 1500000n });
    expect(parseDecimalAmount({ text: " 1.1234567 ", decimals: 6 })).toEqual({ kind: "Refused", reason: "TooManyDecimals" });
  });
});
