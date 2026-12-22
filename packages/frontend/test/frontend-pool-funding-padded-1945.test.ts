// spec/frontend/projections.md, "Pool funding is Funded, Withdrawn or points only"
import { describe, expect, it } from "vitest";
import { cyclePoolFunding, payingVaultFreeMinor, zeroedPoolCap } from "../src/kernels/poolFunding.ts";

describe("pool funding recording spelling", () => {
  it("zeroes a padded stablecoin cap in dollars and reads a padded committed cycle as funded", () => {
    const funding = { display: "PointsOnly" } as never;
    expect(zeroedPoolCap({ monthlyPool: true, monthlyCapMinor: 5n, hasCycleCaps: false, assetKind: " Stablecoin " } as never, funding)?.monthlyCapDisplay).toBe("$0");
    expect(zeroedPoolCap({ monthlyPool: true, monthlyCapMinor: 5n, hasCycleCaps: false, assetKind: "token" } as never, funding)?.monthlyCapDisplay).toBe("0 TOKEN");
    expect(cyclePoolFunding({ cycleId: " 2026-12 ", fundingState: " Committed ", committedMinor: 5n, deployments: [] } as never)).toEqual({ funded: true, fundedMinor: 5n });
    expect(cyclePoolFunding({ cycleId: "2026-12", fundingState: " Pledged ", committedMinor: 5n, deployments: [] } as never).funded).toBe(false);
  });

  it("matches a padded paying vault to its deployment", () => {
    const deployments = [{ network: " base-mainnet ", vault: " 0xABC " }];
    const vaults = [{ network: "Base-Mainnet", vault: "0xabc", freeBalance: 7n }];
    expect(payingVaultFreeMinor(deployments as never, vaults as never, (network) => network === "base-mainnet")).toBe(7n);
  });
});
