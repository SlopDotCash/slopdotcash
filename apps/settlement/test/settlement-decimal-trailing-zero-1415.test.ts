// spec/settlement/money.md, "Contract amounts stay inside the unsigned integer range of their network"
import { describe, expect, it } from "vitest";
import { parseDecimalAmount } from "../src/kernels/amounts.ts";

describe("decimal amount parsing", () => {
  it("reads extra fraction digits that are only zeros as the exact amount", () => {
    expect(parseDecimalAmount({ text: "1.5000000", decimals: 6 })).toEqual({ kind: "Parsed", amount: 1_500_000n });
    expect(parseDecimalAmount({ text: "2.0000000", decimals: 6 })).toEqual({ kind: "Parsed", amount: 2_000_000n });
  });

  it("still refuses a fraction that is finer than the asset's decimals", () => {
    expect(parseDecimalAmount({ text: "1.5000001", decimals: 6 })).toEqual({ kind: "Refused", reason: "TooManyDecimals" });
    expect(parseDecimalAmount({ text: "0.0000001", decimals: 6 })).toEqual({ kind: "Refused", reason: "TooManyDecimals" });
  });
});
