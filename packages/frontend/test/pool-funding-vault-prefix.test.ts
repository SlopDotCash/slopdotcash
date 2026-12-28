// spec/frontend/projections.md, "Pool funding is Funded, Withdrawn or points only"
import { describe, expect, it } from "vitest";
import { payingVaultFreeMinor, type FundingVault } from "../src/kernels/poolFunding.ts";

const vault = (network: string, address: string, freeBalance: bigint): FundingVault => ({
  network,
  vault: address,
  freeBalance,
  totalGrossWithdrawn: 0n,
  monthStarts: [],
});

describe("paying vault free balance", () => {
  it("counts a vault recorded with an uppercase 0X prefix", () => {
    const recorded = "0X4F891B8C3D3FAB9150FCDC94176B96863CD02899";
    const read = "0x4f891b8c3d3fab9150fcdc94176b96863cd02899";
    expect(payingVaultFreeMinor([{ network: "base-mainnet", vault: recorded }], [vault("base-mainnet", read, 42n)], () => true)).toBe(42n);
    expect(payingVaultFreeMinor([{ network: "base-mainnet", vault: read }], [vault("base-mainnet", recorded, 42n)], () => true)).toBe(42n);
  });

  it("keeps Solana vault spellings case-sensitive", () => {
    expect(payingVaultFreeMinor([{ network: "solana-mainnet", vault: "AbC" }], [vault("solana-mainnet", "aBc", 42n)], () => true)).toBeUndefined();
  });
});
