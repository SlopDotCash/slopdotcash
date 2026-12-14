// spec/settlement/referralPublication.md, "History, native holds and cumulative claims remain bounded"
import { describe, expect, it } from "vitest";
import { epochClaimable } from "../src/referrals/claimsView.ts";

describe("epochClaimable", () => {
  it("opens a due epoch and honours the pause cutoff", () => {
    expect(epochClaimable({ voided: false, claimableAt: 100 }, 200, false, 0)).toBe(true);
    expect(epochClaimable({ voided: false, claimableAt: 100 }, 200, true, 50)).toBe(false);
  });

  it("does not open on non-finite times", () => {
    expect(epochClaimable({ voided: false, claimableAt: 100 }, 200, true, Number.NaN)).toBe(false);
    expect(epochClaimable({ voided: false, claimableAt: 100 }, Number.POSITIVE_INFINITY, false, 0)).toBe(false);
    expect(epochClaimable({ voided: false, claimableAt: Number.NEGATIVE_INFINITY }, 200, false, 0)).toBe(false);
  });
});
