// spec/settlement/money.md, "Ordinary fees round upward and private splits require exact division"
import { describe, expect, it } from "vitest";
import { payoutFee, type PayoutPolicy } from "../src/kernels/payout.ts";

describe("payout fee policy", () => {
  it("names each known policy fee", () => {
    expect(payoutFee({ gross: 1_000_000n, policy: "ordinary" })).toBe(20_000n);
    expect(payoutFee({ gross: 1_000_000n, policy: "security-bounty" })).toBe(250_000n);
  });

  it("names no fee for an unknown policy", () => {
    expect(payoutFee({ gross: 1_000_000n, policy: "unknown" as PayoutPolicy })).toBeUndefined();
  });
});
