// spec/settlement/money.md, "Ordinary fees round upward and private splits require exact division"
import { describe, expect, it } from "vitest";
import { payoutFee } from "../src/kernels/payout.ts";
describe("payout policy recorded padded", () => {
  it("still charges its own fee", () => {
    expect(payoutFee({ gross: 1_000_000n, policy: " Ordinary " as never })).toBe(20_000n);
    expect(payoutFee({ gross: 51n, policy: "ORDINARY" as never })).toBe(2n);
    expect(payoutFee({ gross: 1_000_000n, policy: " Security-Bounty " as never })).toBe(250_000n);
    expect(payoutFee({ gross: 1_000_000n, policy: "ordinary" })).toBe(20_000n);
  });
  it("still reads an impossible split or an out-of-range gross as no fee", () => {
    expect(payoutFee({ gross: 5n, policy: " Security-Bounty " as never })).toBeUndefined();
    expect(payoutFee({ gross: 0n, policy: " Ordinary " as never })).toBeUndefined();
    expect(payoutFee({ gross: 11n, policy: " Ordinary " as never, maximum: 10n })).toBeUndefined();
  });
});
