// spec/frontend/projections.md, "Pool funding is Funded, Withdrawn or points only"
import { describe, expect, it } from "vitest";
import { payingVaultFreeMinor } from "../src/kernels/poolFunding.ts";

describe("paying vault matching spelling", () => {
  it("counts a vault whose network and address are capitalised or padded", () => {
    const deployments = [{ network: " Base-Mainnet ", vault: " 0XABC " }];
    const vaults = [{ network: "base-mainnet", vault: "0xabc", freeBalance: 7n }];
    expect(payingVaultFreeMinor(deployments, vaults, () => true)).toBe(7n);
  });

  it("still leaves out a vault that is not a recorded deployment", () => {
    const deployments = [{ network: "base-mainnet", vault: "0xabc" }];
    const vaults = [{ network: "base-mainnet", vault: "0xdef", freeBalance: 7n }];
    expect(payingVaultFreeMinor(deployments, vaults, () => true)).toBeUndefined();
  });
});
