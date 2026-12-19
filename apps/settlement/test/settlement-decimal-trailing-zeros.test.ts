import { describe, expect, it } from "vitest";
import { parseDecimalAmount } from "../src/kernels/amounts.ts";

describe("decimal amount trailing zeros", () => {
  it("fits an exact amount whose extra fraction digits are zeros", () => {
    expect(parseDecimalAmount({ text: "1.500", decimals: 2 })).toEqual({ kind: "Parsed", amount: 150n });
    expect(parseDecimalAmount({ text: "2.000", decimals: 2 })).toEqual({ kind: "Parsed", amount: 200n });
    expect(parseDecimalAmount({ text: "1.50", decimals: 2 })).toEqual({ kind: "Parsed", amount: 150n });
  });
  it("still refuses a fraction that needs more places", () => {
    expect(parseDecimalAmount({ text: "1.501", decimals: 2 })).toEqual({ kind: "Refused", reason: "TooManyDecimals" });
  });
});
