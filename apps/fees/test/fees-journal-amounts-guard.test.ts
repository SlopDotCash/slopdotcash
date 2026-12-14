// spec/fees/conversion.md, "Native gas is reserved before signing and committed atomically with the signed row"
import { describe, expect, it } from "vitest";
import { nativeUnits, nativeWei, withinReservation } from "../src/journal/amounts.ts";

describe("journal amounts", () => {
  it("converts and reserves valid native gas", () => {
    expect(nativeUnits(1500000n, false)).toBe(2n);
    expect(nativeWei(2n, false)).toBe(2000000n);
    expect(withinReservation(21000n, 10n, 300000n)).toBe(true);
  });

  it("never reserves a negative amount", () => {
    expect(nativeUnits(-2500000n, false)).toBe(0n);
    expect(nativeUnits(-2500000n, true)).toBe(0n);
    expect(nativeWei(-2n, false)).toBe(0n);
    expect(withinReservation(-21000n, -10n, 300000n)).toBe(false);
    expect(withinReservation(21000n, -10n, 300000n)).toBe(false);
  });
});
