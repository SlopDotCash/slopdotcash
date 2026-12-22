// spec/frontend/projections.md, "Pool funding is Funded, Withdrawn or points only"
import { describe, expect, it } from "vitest";
import { cyclePoolFunding, payingVaultFreeMinor, zeroedPoolCap } from "../src/kernels/poolFunding.ts";

describe("pool funding recording spelling", () => {
  it("names a padded pool funding the same as an ordinary one", () => {
    expect(payingVaultFreeMinor(
      [{ network: " Base-Mainnet ", vault: " 0XABC " }],
      [{ network: "base-mainnet", vault: "0xabc", freeBalance: 7n }] as never,
      (network) => network === "base-mainnet",
    )).toBe(7n);
    expect(cyclePoolFunding({ cycleId: " 2026-12 ", fundingState: " Committed " as never, committedMinor: 5n, deployments: [] }))
      .toEqual({ funded: true, fundedMinor: 5n });
    expect(zeroedPoolCap(
      { monthlyPool: true, monthlyCapMinor: 5n, hasCycleCaps: false, assetKind: " Stablecoin " as never },
      { display: " PoolWithdrawn " } as never,
    )).toEqual({ monthlyCapMinor: 0n, monthlyCapDisplay: "$0" });
    expect(zeroedPoolCap(
      { monthlyPool: true, monthlyCapMinor: 5n, hasCycleCaps: false, assetKind: "token" },
      { display: " PoolFunded " } as never,
    )).toBeUndefined();
  });

  it("still names an ordinary pool funding as before", () => {
    expect(cyclePoolFunding({ cycleId: "2026-12", fundingState: "pledged", committedMinor: 5n, deployments: [] }))
      .toEqual({ funded: false, fundedMinor: 5n });
    expect(payingVaultFreeMinor([{ network: "base-mainnet", vault: "0xabc" }], undefined, () => true)).toBeUndefined();
    expect(payingVaultFreeMinor(
      [{ network: " ", vault: " " }],
      [{ network: "", vault: "", freeBalance: 7n }] as never,
      () => true,
    )).toBeUndefined();
  });
});
