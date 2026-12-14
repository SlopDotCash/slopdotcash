// spec/settlement/referrals.md, "Poster gas has transaction and UTC-day ceilings"
import { describe, expect, it } from "vitest";
import { actualWei, gasLimitWithMargin, maxFeePerGasFor, reservedWei, withinTransactionCeiling } from "../src/referrals/gas.ts";

describe("poster gas amounts", () => {
  it("reads a negative gas input as no gas instead of a positive reservation", () => {
    expect(gasLimitWithMargin(-100n)).toBe(0n);
    expect(maxFeePerGasFor(-100n, 5n)).toBe(5n);
    expect(reservedWei(-2n, -3n)).toBe(0n);
    expect(withinTransactionCeiling(reservedWei(-2n, -3n))).toBe(false);
    expect(actualWei(-2n, -3n, 10n, 10n)).toBe(0n);
    expect(gasLimitWithMargin(100n)).toBe(130n);
    expect(maxFeePerGasFor(100n, 5n)).toBe(125n);
    expect(reservedWei(2n, 3n)).toBe(6n);
  });
});
