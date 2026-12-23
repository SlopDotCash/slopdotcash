// spec/settlement/money.md, "Ordinary fees round upward and private splits require exact division"
import { describe, expect, it } from "vitest";
import { payoutFee } from "../src/kernels/payout.ts";

describe("payout policy recording spelling", () => {
  it("names a padded payout policy the same as an ordinary one", () => {
    expect(payoutFee({ gross: 1000000n, policy: " Ordinary " as never })).toBe(payoutFee({ gross: 1000000n, policy: "ordinary" }));
    expect(payoutFee({ gross: 1000000n, policy: " Security_Bounty " as never })).toBe(payoutFee({ gross: 1000000n, policy: "security-bounty" }));
    expect(payoutFee({ gross: 1000000n, policy: "mystery" as never })).toBeUndefined();
  });

  it("still names an ordinary payout as before", () => {
    expect(payoutFee({ gross: 1000000n, policy: "ordinary" })).toBeDefined();
    expect(payoutFee({ gross: 0n, policy: "ordinary" })).toBeUndefined();
    expect(payoutFee({ gross: -1n, policy: "security-bounty" })).toBeUndefined();
  });
});
