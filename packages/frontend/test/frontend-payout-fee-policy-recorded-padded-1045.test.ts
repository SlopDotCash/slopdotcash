// spec/settlement/money.md, "Ordinary fees round upward and private splits require exact division"
import { describe, expect, it } from "vitest";
import { payoutFee, type PayoutPolicy } from "../src/kernels/payout.ts";
const feeOf = (policy: string, gross = 1_000_000n) => payoutFee({ gross, policy: policy as PayoutPolicy });
describe("payout policy recording spelling", () => {
  it("charges a padded policy the same as an ordinary one", () => {
    expect(feeOf(" Ordinary ")).toBe(feeOf("ordinary"));
    expect(feeOf(" Ordinary ")).toBe(20_000n);
    expect(feeOf(" Ordinary ", 5n)).toBe(1n);
    expect(feeOf(" SECURITY_BOUNTY ")).toBe(feeOf("security-bounty"));
    expect(feeOf(" Security Bounty ")).toBe(250_000n);
  });
  it("still charges an ordinary policy as before", () => {
    expect(feeOf("ordinary")).toBe(20_000n);
    expect(feeOf("security-bounty")).toBe(250_000n);
    expect(feeOf("security-bounty", 5n)).toBeUndefined();
    expect(feeOf("ordinary", 0n)).toBeUndefined();
  });
});
