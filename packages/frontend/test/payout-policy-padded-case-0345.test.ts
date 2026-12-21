// spec/settlement/money.md, "Ordinary fees round upward and private splits require exact division"
import { describe, expect, it } from "vitest";
import { payoutFee } from "../src/kernels/payout.ts";

describe("payout policy recording spelling", () => {
  it("reads a padded policy the same as an ordinary one", () => {
    expect(payoutFee({ gross: 10_001n, policy: " Ordinary " as never })).toBe(payoutFee({ gross: 10_001n, policy: "ordinary" }));
    expect(payoutFee({ gross: 10_001n, policy: "ordinary" })).toBeDefined();
    expect(payoutFee({ gross: 10_000n, policy: " Security-Bounty " as never })).toBe(payoutFee({ gross: 10_000n, policy: "security-bounty" }));
  });

  it("still refuses a non-positive amount", () => {
    expect(payoutFee({ gross: 0n, policy: " Ordinary " as never })).toBeUndefined();
  });
});
