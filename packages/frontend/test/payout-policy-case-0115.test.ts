// spec/settlement/money.md, "Ordinary fees round upward and private splits require exact division"
import { describe, expect, it } from "vitest";
import { payoutFee } from "../src/kernels/payout.ts";

describe("payout policy spelling", () => {
  it("charges the ordinary fee for a capitalised ordinary policy", () => {
    const fee = payoutFee({ gross: 101n, policy: "ordinary" });
    expect(fee).toBeDefined();
    expect(payoutFee({ gross: 101n, policy: " Ordinary " as never })).toBe(fee);
  });

  it("still charges the bounty quarter and refuses unknown policies", () => {
    expect(payoutFee({ gross: 100n, policy: " Security-Bounty " as never })).toBe(25n);
    expect(payoutFee({ gross: 101n, policy: "security-bounty" })).toBeUndefined();
    expect(payoutFee({ gross: 100n, policy: "mystery" as never })).toBeUndefined();
  });
});
