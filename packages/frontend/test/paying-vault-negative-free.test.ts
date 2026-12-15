// spec/frontend/projections.md, "Pool funding is Funded, Withdrawn or points only"
import { describe, expect, it } from "vitest";
import { payingVaultFreeMinor } from "../src/kernels/poolFunding.ts";

const deployments = [
  { network: "base-mainnet", vault: "0xaaa" },
  { network: "base-mainnet", vault: "0xbbb" },
];
const pays = () => true;

describe("payingVaultFreeMinor negative free balance", () => {
  it("does not count a negative free balance as free funds", () => {
    expect(payingVaultFreeMinor(deployments, [{ network: "base-mainnet", vault: "0xaaa", freeBalance: -50n }], pays)).toBeUndefined();
    expect(
      payingVaultFreeMinor(
        deployments,
        [
          { network: "base-mainnet", vault: "0xaaa", freeBalance: -50n },
          { network: "base-mainnet", vault: "0xbbb", freeBalance: 100n },
        ],
        pays,
      ),
    ).toBe(100n);
  });

  it("keeps null, zero, and positive reads as before", () => {
    expect(payingVaultFreeMinor(deployments, [{ network: "base-mainnet", vault: "0xaaa", freeBalance: null }], pays)).toBeUndefined();
    expect(payingVaultFreeMinor(deployments, [{ network: "base-mainnet", vault: "0xaaa", freeBalance: 0n }], pays)).toBe(0n);
    expect(payingVaultFreeMinor(deployments, [{ network: "base-mainnet", vault: "0xaaa", freeBalance: 100n }], pays)).toBe(100n);
  });
});
