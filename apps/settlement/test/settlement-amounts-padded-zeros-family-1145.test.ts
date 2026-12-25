// spec/settlement/money.md, "Contract amounts stay inside the unsigned integer range of their network"
import { describe, expect, it } from "vitest";
import { MAX_BASE_UNITS, MAX_SOLANA_BASE_UNITS, maxBaseUnitsFor, parseBaseUnits, parseDecimalAmount, parseNativeCostLimit, withinNetworkRange } from "../src/kernels/amounts.ts";

describe("settlement amount spelling reading", () => {
  it("reads padded or zero-prefixed amounts and a capitalised family as themselves", () => {
    expect(parseBaseUnits("100")).toBe(100n);
    expect(parseBaseUnits(" 0100 ")).toBe(100n);
    expect(parseBaseUnits("000")).toBe(0n);
    expect(parseBaseUnits("1.5")).toBeUndefined();
    expect(parseNativeCostLimit(" 0100 ")).toBe(100n);
    expect(parseNativeCostLimit("0")).toBeUndefined();
    expect(parseDecimalAmount({ text: " 001.50 ", decimals: 2 })).toEqual({ kind: "Parsed", amount: 150n });
    expect(parseDecimalAmount({ text: "0.00", decimals: 2 })).toEqual({ kind: "Refused", reason: "OutOfRange" });
    expect(parseDecimalAmount({ text: "1.234", decimals: 2 })).toEqual({ kind: "Refused", reason: "TooManyDecimals" });
    expect(maxBaseUnitsFor("Solana" as never)).toBe(MAX_SOLANA_BASE_UNITS);
    expect(maxBaseUnitsFor(" solana " as never)).toBe(MAX_SOLANA_BASE_UNITS);
    expect(maxBaseUnitsFor("evm")).toBe(MAX_BASE_UNITS);
    expect(withinNetworkRange(100n, "Solana" as never)).toBe(true);
    expect(withinNetworkRange(2n ** 64n, "Solana" as never)).toBe(false);
  });
});
