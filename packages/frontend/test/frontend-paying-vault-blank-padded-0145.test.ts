// spec/frontend/projections.md, "Pool funding is Funded, Withdrawn or points only"
import { describe, expect, it } from "vitest";
import { type FundingVault, payingVaultFreeMinor } from "../src/kernels/poolFunding.ts";

const vault = (over: Partial<FundingVault>): FundingVault => ({
  network: "base-mainnet",
  vault: "0xabc0000000000000000000000000000000000001",
  freeBalance: 250_000_000n,
  totalGrossWithdrawn: 0n,
  monthStarts: [],
  ...over,
});

describe("paying vault recorded blank, padded or in another case", () => {
  it("counts its free balance once on its own network", () => {
    const deployments = [{ network: " Base-Mainnet ", vault: " 0XABC0000000000000000000000000000000000001 " }];
    expect(payingVaultFreeMinor(deployments, [vault({}), vault({})], (network) => network === "base-mainnet")).toBe(250_000_000n);
  });

  it("never counts a blank or negative record", () => {
    expect(payingVaultFreeMinor([{ network: " ", vault: " " }], [vault({ network: "", vault: "" })], () => true)).toBeUndefined();
    expect(payingVaultFreeMinor([{ network: "base-mainnet", vault: "0xabc0000000000000000000000000000000000001" }], [vault({ freeBalance: -5n })], () => true)).toBeUndefined();
  });
});
