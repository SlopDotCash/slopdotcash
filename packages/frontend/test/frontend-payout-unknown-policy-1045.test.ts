import { describe, expect, it } from "vitest";
import { payoutFee } from "../src/kernels/payout.ts";

describe("payoutFee policy", () => {
  it("refuses an unknown policy instead of pricing it as a security bounty", () => {
    expect(payoutFee({ gross: 1_000_000n, policy: "unknown" as never })).toBeUndefined();
    expect(payoutFee({ gross: 1_000_000n, policy: "" as never })).toBeUndefined();
  });
  it("keeps both known policies", () => {
    expect(payoutFee({ gross: 1_000_000n, policy: "ordinary" })).toBe(20_000n);
    expect(payoutFee({ gross: 1_000_000n, policy: "security-bounty" })).toBe(250_000n);
  });
});
