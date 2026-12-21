// spec/frontend/projections.md, "Pool funding is Funded, Withdrawn or points only"
import { describe, expect, it } from "vitest";
import { payingVaultFreeMinor, type FundingVault } from "../src/kernels/poolFunding.ts";

const vault = (address: string, freeBalance: bigint) =>
  ({ network: "base-mainnet", vault: address, freeBalance, totalGrossWithdrawn: 0n, monthStarts: [] }) as unknown as FundingVault;

describe("paying vault free funds", () => {
  it("counts a vault recorded with a capital 0X prefix", () => {
    expect(payingVaultFreeMinor([{ network: "base-mainnet", vault: "0xabc" }], [vault("0XABC", 5n)], () => true)).toBe(5n);
  });
  it("still leaves out a different vault", () => {
    expect(payingVaultFreeMinor([{ network: "base-mainnet", vault: "0xabc" }], [vault("0xdef", 5n)], () => true)).toBeUndefined();
    expect(payingVaultFreeMinor([{ network: "base-mainnet", vault: "0xabc" }], [vault("0xABC", 5n)], () => true)).toBe(5n);
  });
});
