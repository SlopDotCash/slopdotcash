// spec/settlement/money.md, "Contract amounts stay inside the unsigned integer range of their network"
import { describe, expect, it } from "vitest";
import { payoutFee } from "../src/kernels/payout.ts";

describe("payout fee", () => {
  it("does not price an unknown policy as a security bounty", () => {
    expect(payoutFee({ gross: 100n, policy: "security_bounty" as never })).toBeUndefined();
    expect(payoutFee({ gross: 100n, policy: "Ordinary" as never })).toBeUndefined();
    expect(payoutFee({ gross: 100n, policy: "security-bounty" })).toBe(25n);
  });

  it("does not let a caller maximum widen the contract amount range", () => {
    const gross = (1n << 128n) + 4n;
    expect(payoutFee({ gross, policy: "security-bounty", maximum: 1n << 200n })).toBeUndefined();
    expect(payoutFee({ gross: 100n, policy: "ordinary", maximum: 50n })).toBeUndefined();
  });
});
