// spec/settlement/money.md, "Contract amounts stay inside the unsigned integer range of their network"
import { describe, expect, it } from "vitest";
import { parseDecimalAmount } from "../src/kernels/amounts.ts";

describe("settlement decimal amount parsing", () => {
  it("trailing zeros past the decimals do not refuse an exact amount", () => {
    expect(parseDecimalAmount({ text: "1.100", decimals: 2 })).toEqual({ kind: "Parsed", amount: 110n });
    expect(parseDecimalAmount({ text: "2.00", decimals: 0 })).toEqual({ kind: "Parsed", amount: 2n });
    expect(parseDecimalAmount({ text: "1.101", decimals: 2 })).toEqual({ kind: "Refused", reason: "TooManyDecimals" });
  });
});
