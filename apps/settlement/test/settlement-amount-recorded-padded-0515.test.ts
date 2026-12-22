// spec/settlement/money.md, "Contract amounts stay inside the unsigned integer range of their network"
import { describe, expect, it } from "vitest";
import { MAX_SOLANA_BASE_UNITS, maxBaseUnitsFor, parseBaseUnits, parseDecimalAmount, parseNativeCostLimit, withinNetworkRange } from "../src/kernels/amounts.ts";

describe("amount recording spelling", () => {
  it("names a padded amount the same as an ordinary one", () => {
    expect(parseBaseUnits(" 123 ")).toBe(123n);
    expect(parseNativeCostLimit(" 5 ")).toBe(5n);
    expect(parseDecimalAmount({ text: " 1.25 ", decimals: 6 })).toEqual({ kind: "Parsed", amount: 1250000n });
    expect(maxBaseUnitsFor(" Solana " as never)).toBe(MAX_SOLANA_BASE_UNITS);
    expect(withinNetworkRange(MAX_SOLANA_BASE_UNITS, " SOLANA " as never)).toBe(true);
    expect(withinNetworkRange(MAX_SOLANA_BASE_UNITS + 1n, " Solana " as never)).toBe(false);
  });

  it("still names an ordinary amount as before", () => {
    expect(parseBaseUnits("123")).toBe(123n);
    expect(parseBaseUnits("0123")).toBeUndefined();
    expect(parseNativeCostLimit("0")).toBeUndefined();
    expect(parseDecimalAmount({ text: "1.25", decimals: 6 })).toEqual({ kind: "Parsed", amount: 1250000n });
    expect(parseDecimalAmount({ text: "not an amount", decimals: 6 }).kind).toBe("Refused");
  });
});
