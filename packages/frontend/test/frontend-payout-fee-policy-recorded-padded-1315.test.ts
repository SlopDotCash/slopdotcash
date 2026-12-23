// spec/settlement/money.md, "Ordinary fees round upward and private splits require exact division"
import { describe, expect, it } from "vitest";
import { payoutFee } from "../src/kernels/payout.ts";
const feeOf = (gross: bigint, policy: string) =>
  payoutFee({ gross, policy } as unknown as Parameters<typeof payoutFee>[0]);
describe("payout fee policy recording spelling", () => {
  it("charges a padded policy the same as an ordinary one", () => {
    expect(feeOf(1_000_000n, " Ordinary ")).toBe(20_000n);
    expect(feeOf(1_000_000n, "Security Bounty")).toBe(250_000n);
    expect(feeOf(51n, "ORDINARY")).toBe(2n);
    expect(feeOf(1_000_000n, "private-split")).toBeUndefined();
  });
  it("still charges an ordinary policy as before", () => {
    expect(feeOf(1_000_000n, "ordinary")).toBe(20_000n);
    expect(feeOf(1_000_000n, "security-bounty")).toBe(250_000n);
    expect(feeOf(5n, "security-bounty")).toBeUndefined();
    expect(feeOf(0n, "ordinary")).toBeUndefined();
  });
});
