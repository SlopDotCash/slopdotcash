// spec/settlement/money.md, "Ordinary fees round upward and private splits require exact division"
import { describe, expect, it } from "vitest";
import { payoutFee } from "../src/kernels/payout.ts";

describe("payout policy recording spelling", () => {
  it("fees a padded policy the same as an ordinary one", () => {
    const gross = 1_000_000n;
    expect(payoutFee({ gross, policy: " Ordinary " as never })).toBe(payoutFee({ gross, policy: "ordinary" }));
    expect(payoutFee({ gross, policy: "ordinary" })).toBeDefined();
    expect(payoutFee({ gross, policy: " Security-Bounty " as never })).toBe(payoutFee({ gross, policy: "security-bounty" }));
    expect(payoutFee({ gross: 0n, policy: " Ordinary " as never })).toBeUndefined();
  });
});
