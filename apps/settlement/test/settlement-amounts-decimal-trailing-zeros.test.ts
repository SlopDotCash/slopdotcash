// spec/settlement/money.md, "Contract amounts stay inside the unsigned integer range of their network"
import { describe, expect, it } from "vitest";
import { parseDecimalAmount } from "../src/kernels/amounts.ts";

describe("decimal amount trailing fraction zeros", () => {
  it("an exact amount with trailing fraction zeros fits its asset decimals", () => {
    expect(parseDecimalAmount({ text: "1.2300", decimals: 2 })).toEqual({ kind: "Parsed", amount: 123n });
    expect(parseDecimalAmount({ text: "1.200", decimals: 2 })).toEqual({ kind: "Parsed", amount: 120n });
    expect(parseDecimalAmount({ text: "2.000", decimals: 0 })).toEqual({ kind: "Parsed", amount: 2n });
  });

  it("a fraction that is not exact at the asset decimals is still refused", () => {
    expect(parseDecimalAmount({ text: "1.2340", decimals: 2 })).toEqual({ kind: "Refused", reason: "TooManyDecimals" });
    expect(parseDecimalAmount({ text: "1.001", decimals: 2 })).toEqual({ kind: "Refused", reason: "TooManyDecimals" });
  });
});
