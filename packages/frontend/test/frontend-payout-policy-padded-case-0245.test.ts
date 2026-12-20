// spec/settlement/money.md, "Ordinary fees round upward and private splits require exact division"
import { describe, expect, it } from "vitest";
import { type PayoutPolicy, payoutFee } from "../src/kernels/payout.ts";

describe("payout policy recorded padded or in another case", () => {
  it("pays the fee of its own policy", () => {
    const gross = 4_000_000n;
    expect(payoutFee({ gross, policy: " Ordinary " as PayoutPolicy })).toBe(payoutFee({ gross, policy: "ordinary" }));
    expect(payoutFee({ gross, policy: "SECURITY-BOUNTY" as PayoutPolicy })).toBe(payoutFee({ gross, policy: "security-bounty" }));
  });

  it("pays no fee for an unknown or blank policy", () => {
    expect(payoutFee({ gross: 4_000_000n, policy: "unknown" as PayoutPolicy })).toBeUndefined();
    expect(payoutFee({ gross: 4_000_000n, policy: " " as PayoutPolicy })).toBeUndefined();
  });
});
