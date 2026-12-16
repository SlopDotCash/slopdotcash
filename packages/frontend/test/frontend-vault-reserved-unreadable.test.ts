// spec/settlement/vaultSnapshots.md, "A failed refresh keeps the last totals marked stale"
import { describe, expect, it } from "vitest";
import { reservedOf } from "../src/screens/funding/vault/VaultTotals.tsx";
describe("vault reserved unreadable", () => {
  it("unreadable reserved funds read as not reported", () => {
    expect(reservedOf({ reserved: "soon", reservedPrincipal: null, reservedFees: null })).toBeNull();
    expect(reservedOf({ reserved: null, reservedPrincipal: "-5", reservedFees: "5" })).toBeNull();
    expect(reservedOf({ reserved: null, reservedPrincipal: "0x10", reservedFees: "5" })).toBeNull();
  });
  it("readable reserved funds still add up", () => {
    expect(reservedOf({ reserved: "42", reservedPrincipal: null, reservedFees: null })).toBe("42");
    expect(reservedOf({ reserved: null, reservedPrincipal: "40", reservedFees: "2" })).toBe("42");
    expect(reservedOf({ reserved: null, reservedPrincipal: null, reservedFees: "2" })).toBeNull();
  });
});
