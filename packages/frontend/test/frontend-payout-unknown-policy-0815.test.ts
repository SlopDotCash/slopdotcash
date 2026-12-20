import { describe, expect, it } from "vitest";
import { payoutFee } from "../src/kernels/payout.ts";

describe("payout fee policy", () => {
  it("charges each named policy its own fee", () => {
    expect(payoutFee({ gross: 1_000_000n, policy: "ordinary" })).toBe(20_000n);
    expect(payoutFee({ gross: 1_000_000n, policy: "security-bounty" })).toBe(250_000n);
  });

  it("refuses an unknown policy instead of charging the security-bounty fee", () => {
    expect(payoutFee({ gross: 1_000_000n, policy: "mystery" as never })).toBeUndefined();
    expect(payoutFee({ gross: 1_000_000n, policy: "" as never })).toBeUndefined();
  });
});
