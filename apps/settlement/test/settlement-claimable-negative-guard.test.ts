// spec/settlement/referralPublication.md, "The claims read answers only the signed-in account's cached view of the active root and says when it is stale"
import { describe, expect, it } from "vitest";
import { claimableAmount } from "../src/referrals/claimsView.ts";

describe("claimableAmount", () => {
  it("pays the unclaimed part of a leaf", () => {
    expect(claimableAmount(100n, 30n, false)).toBe(70n);
    expect(claimableAmount(30n, 100n, false)).toBe(0n);
    expect(claimableAmount(100n, 30n, true)).toBe(0n);
  });

  it("does not make a negative balance claimable", () => {
    expect(claimableAmount(-5n, -10n, false)).toBe(0n);
    expect(claimableAmount(100n, -30n, false)).toBe(0n);
  });
});
