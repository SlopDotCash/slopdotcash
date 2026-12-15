// spec/settlement/money.md, "Every amount contains only integer limbs from zero through 999"
import { describe, expect, it } from "vitest";
import { parseDecimalAmount } from "../src/kernels/amounts.ts";

describe("parseDecimalAmount trailing fraction zeros", () => {
  it("accepts a fraction that is exact at the token's decimals", () => {
    expect(parseDecimalAmount({ text: "1.10", decimals: 1 })).toEqual({ kind: "Parsed", amount: 11n });
    expect(parseDecimalAmount({ text: "2.0", decimals: 0 })).toEqual({ kind: "Parsed", amount: 2n });
    expect(parseDecimalAmount({ text: "1.100", decimals: 2 })).toEqual({ kind: "Parsed", amount: 110n });
  });

  it("still refuses a fraction with significant digits past the decimals", () => {
    expect(parseDecimalAmount({ text: "1.01", decimals: 1 })).toEqual({ kind: "Refused", reason: "TooManyDecimals" });
    expect(parseDecimalAmount({ text: "1.1", decimals: 0 })).toEqual({ kind: "Refused", reason: "TooManyDecimals" });
    expect(parseDecimalAmount({ text: "0.00", decimals: 0 })).toEqual({ kind: "Refused", reason: "OutOfRange" });
  });
});
