// spec/settlement/money.md, "Ordinary fees round upward and private splits require exact division"
import { describe, expect, it } from "vitest";
import { payoutFee } from "../src/kernels/payout.ts";

describe("payout fee policy", () => {
  it("does not price an unknown policy as a security bounty", () => {
    expect(payoutFee({ gross: 10000n, policy: "mystery" as never, maximum: 100000n })).toBeUndefined();
    expect(payoutFee({ gross: 10000n, policy: "security-bounty", maximum: 100000n })).toBe(2500n);
  });
});
