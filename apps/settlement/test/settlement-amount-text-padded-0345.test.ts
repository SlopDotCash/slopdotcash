// spec/settlement/money.md, "Contract amounts stay inside the unsigned integer range of their network"
import { describe, expect, it } from "vitest";
import { MAX_SOLANA_BASE_UNITS, maxBaseUnitsFor, parseBaseUnits, parseDecimalAmount, parseNativeCostLimit, withinNetworkRange } from "../src/kernels/amounts.ts";

describe("amount recording spelling", () => {
  it("names a padded amount the same as an ordinary one", () => {
    expect(parseBaseUnits(" 5 ")).toBe(5n);
    expect(parseNativeCostLimit(" 5 ")).toBe(5n);
    expect(parseDecimalAmount({ text: " 1.5 ", decimals: 6 })).toEqual({ kind: "Parsed", amount: 1500000n });
    expect(maxBaseUnitsFor(" Solana " as never)).toBe(MAX_SOLANA_BASE_UNITS);
    expect(withinNetworkRange(MAX_SOLANA_BASE_UNITS + 1n, " Solana " as never)).toBe(false);
  });

  it("still names an ordinary amount as before", () => {
    expect(parseBaseUnits("5")).toBe(5n);
    expect(parseBaseUnits("5x")).toBeUndefined();
    expect(maxBaseUnitsFor("solana")).toBe(MAX_SOLANA_BASE_UNITS);
    expect(withinNetworkRange(1n, "solana")).toBe(true);
  });
});
