import { describe, expect, it } from "vitest";
import { payoutFee } from "../src/kernels/payout.ts";

const fee = (policy: string, gross = 10_001n) => payoutFee({ gross, policy: policy as never });

describe("a payout policy recorded in another spelling", () => {
  it("still fees exactly as the recorded policy", () => {
    expect(fee("Ordinary")).toBe(fee("ordinary"));
    expect(fee(" Ordinary ")).toBe(fee("ordinary"));
    expect(fee("security_bounty")).toBe(fee("security-bounty"));
    expect(fee("Security Bounty")).toBe(fee("security-bounty"));
    expect(fee("ordinary")).toBeDefined();
  });
  it("refuses an unknown policy instead of feeing it as a bounty", () => {
    expect(fee("something-else")).toBeUndefined();
    expect(fee("")).toBeUndefined();
    expect(fee("ordinary", 0n)).toBeUndefined();
  });
});
