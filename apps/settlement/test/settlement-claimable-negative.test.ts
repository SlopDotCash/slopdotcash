// spec/settlement/referralPublication.md, "The claims read answers only the signed-in account's cached view of the active root and says when it is stale"
import { describe, expect, it } from "vitest";
import { claimableAmount } from "../src/referrals/claimsView.ts";

describe("claimable amount sign", () => {
  it("leaves nothing claimable from impossible negative figures", () => {
    expect(claimableAmount(-5n, -10n, false)).toBe(0n);
    expect(claimableAmount(10n, -1n, false)).toBe(0n);
    expect(claimableAmount(-1n, 0n, false)).toBe(0n);
  });
  it("still claims the unclaimed remainder", () => {
    expect(claimableAmount(10n, 4n, false)).toBe(6n);
    expect(claimableAmount(4n, 10n, false)).toBe(0n);
    expect(claimableAmount(10n, 4n, true)).toBe(0n);
  });
});
