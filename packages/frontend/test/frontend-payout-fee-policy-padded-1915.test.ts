// spec/settlement/money.md, "Ordinary fees round upward and private splits require exact division"
import { describe, expect, it } from "vitest";
import { payoutFee } from "../src/kernels/payout.ts";

describe("payout policy recording spelling", () => {
  it("takes the ordinary fee for a padded ordinary policy", () => {
    const ordinary = payoutFee({ gross: 1_000_000n, policy: "ordinary" });
    expect(ordinary).toBeDefined();
    expect(payoutFee({ gross: 1_000_000n, policy: " Ordinary " as never })).toBe(ordinary);
    expect(payoutFee({ gross: 1_000_000n, policy: "ORDINARY" as never })).toBe(ordinary);
  });

  it("still reads a padded security-bounty policy as a bounty", () => {
    expect(payoutFee({ gross: 1_000_000n, policy: " Security-Bounty " as never })).toBe(
      payoutFee({ gross: 1_000_000n, policy: "security-bounty" }),
    );
    expect(payoutFee({ gross: 0n, policy: " Ordinary " as never })).toBeUndefined();
  });
});
