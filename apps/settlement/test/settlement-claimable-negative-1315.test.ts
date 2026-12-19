// spec/settlement/referralPublication.md, "The claims read answers only the signed-in account's cached view of the active root and says when it is stale"
import { describe, expect, it } from "vitest";
import { claimableAmount, claimsView } from "../src/referrals/claimsView.ts";

describe("referral claimable amount", () => {
  it("names the unclaimed part of a leaf, and nothing while paused or over-claimed", () => {
    expect(claimableAmount(10n, 3n, false)).toBe(7n);
    expect(claimableAmount(3n, 10n, false)).toBe(0n);
    expect(claimableAmount(10n, 3n, true)).toBe(0n);
  });

  it("names nothing claimable from a negative leaf or claimed amount", () => {
    expect(claimableAmount(-5n, -10n, false)).toBe(0n);
    expect(claimableAmount(-5n, 0n, false)).toBe(0n);
    expect(claimableAmount(5n, -10n, false)).toBe(5n);
  });

  it("keeps a ready view at zero when every recorded amount is negative", () => {
    expect(
      claimsView({ posted: true, cacheKnown: true, rootFiled: true, accrued: -5n, claimed: -10n, leaf: -5n, distributorPaused: false, stale: false }),
    ).toEqual({ status: "Ready", claimable: 0n, pending: 0n });
  });
});
