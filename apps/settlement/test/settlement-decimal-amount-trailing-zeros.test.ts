// spec/settlement/money.md, "Contract amounts stay inside the unsigned integer range of their network"
import { describe, expect, it } from "vitest";
import { parseDecimalAmount } from "../src/kernels/amounts.ts";

describe("parseDecimalAmount", () => {
  it("accepts an exact amount whose fraction only pads past the asset decimals with zeros", () => {
    expect(parseDecimalAmount({ text: "1.5000000", decimals: 6 })).toEqual({ kind: "Parsed", amount: 1500000n });
    expect(parseDecimalAmount({ text: "2.000000000", decimals: 6 })).toEqual({ kind: "Parsed", amount: 2000000n });
    expect(parseDecimalAmount({ text: "3.0", decimals: 0 })).toEqual({ kind: "Parsed", amount: 3n });
  });

  it("still refuses a fraction with a significant digit past the asset decimals", () => {
    expect(parseDecimalAmount({ text: "1.5000001", decimals: 6 })).toEqual({ kind: "Refused", reason: "TooManyDecimals" });
    expect(parseDecimalAmount({ text: "3.5", decimals: 0 })).toEqual({ kind: "Refused", reason: "TooManyDecimals" });
  });
});
