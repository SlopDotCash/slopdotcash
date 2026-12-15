// spec/frontend/projections.md, "Pool funding is Funded, Withdrawn or points only"
import { describe, expect, it } from "vitest";
import { payingVaultFreeMinor } from "../src/kernels/poolFunding.ts";

describe("payingVaultFreeMinor vault spelling", () => {
  it("matches a vault recorded with a lowercase 0x prefix against an uppercase 0X read", () => {
    const deployments = [{ network: "base-mainnet", vault: "0xAbC0000000000000000000000000000000000001" }];
    const vaults = [{ network: "base-mainnet", vault: "0XaBc0000000000000000000000000000000000001", freeBalance: 7n }];
    expect(payingVaultFreeMinor(deployments, vaults, () => true)).toBe(7n);
  });

  it("keeps Solana vault case distinct", () => {
    const deployments = [{ network: "solana-mainnet", vault: "AbC" }];
    const vaults = [{ network: "solana-mainnet", vault: "aBc", freeBalance: 7n }];
    expect(payingVaultFreeMinor(deployments, vaults, () => true)).toBeUndefined();
  });
});
