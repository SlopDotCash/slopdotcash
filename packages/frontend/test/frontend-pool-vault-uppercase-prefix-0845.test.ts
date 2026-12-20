import { describe, expect, it } from "vitest";
import { payingVaultFreeMinor } from "../src/kernels/poolFunding.ts";

describe("paying vault free balance", () => {
  it("matches a vault recorded with an uppercase 0X prefix", () => {
    const deployments = [{ network: "base-mainnet", vault: "0XABCDEF" }];
    const vaults = [{ network: "base-mainnet", vault: "0xabcdef", freeBalance: 5n }] as never;
    expect(payingVaultFreeMinor(deployments, vaults, () => true)).toBe(5n);
  });

  it("still leaves an unrecorded vault out", () => {
    const deployments = [{ network: "base-mainnet", vault: "0x111111" }];
    const vaults = [{ network: "base-mainnet", vault: "0xabcdef", freeBalance: 5n }] as never;
    expect(payingVaultFreeMinor(deployments, vaults, () => true)).toBeUndefined();
  });
});
