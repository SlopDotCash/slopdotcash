// spec/settlement/money.md, "Ordinary fees round upward and private splits require exact division"
import { describe, expect, it } from "vitest";
import { type PayoutPolicy, payoutFee } from "../src/kernels/payout.ts";

describe("payout fee policy", () => {
  it("does not price an unknown policy as a security bounty", () => {
    expect(payoutFee({ gross: 100n, policy: "toString" as PayoutPolicy })).toBeUndefined();
    expect(payoutFee({ gross: 100n, policy: "ordinary " as PayoutPolicy })).toBeUndefined();
  });

  it("still prices the two published policies", () => {
    expect(payoutFee({ gross: 100n, policy: "security-bounty" })).toBe(25n);
    expect(payoutFee({ gross: 101n, policy: "security-bounty" })).toBeUndefined();
    const ordinary = payoutFee({ gross: 100n, policy: "ordinary" });
    expect(ordinary !== undefined && ordinary > 0n && ordinary <= 100n).toBe(true);
  });
});
