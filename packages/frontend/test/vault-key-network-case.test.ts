// spec/frontend/projections.md, "Free funds show how many whole months of the current amount they cover"
import { describe, expect, it } from "vitest";
import { payingVaultFreeMinor } from "../src/kernels/poolFunding.ts";

describe("payingVaultFreeMinor", () => {
  it("a vault recorded under a padded or capitalised network matches its read", () => {
    const deployments = [{ network: " Base-Mainnet ", vault: " 0XABC " }];
    const vaults = [{ network: "base-mainnet", vault: "0xabc", freeBalance: 5n }];
    expect(payingVaultFreeMinor(deployments, vaults, () => true)).toBe(5n);
  });

  it("a non-EVM vault keeps its case while padding is trimmed", () => {
    const deployments = [{ network: "solana", vault: " AbC " }];
    expect(payingVaultFreeMinor(deployments, [{ network: "solana", vault: "AbC", freeBalance: 7n }], () => true)).toBe(7n);
    expect(payingVaultFreeMinor(deployments, [{ network: "solana", vault: "abc", freeBalance: 7n }], () => true)).toBeUndefined();
  });
});
