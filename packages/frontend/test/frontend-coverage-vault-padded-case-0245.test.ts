// spec/frontend/projections.md, "Free funds show how many whole months of the current amount they cover"
import { describe, expect, it } from "vitest";
import type { FundingVault } from "../src/kernels/poolFunding.ts";
import { projectCoverage } from "../src/screens/home/coverage.ts";

const pool = { monthlyPool: true, amount: 100_000_000n } as Parameters<typeof projectCoverage>[0]["pool"];
const vault: FundingVault = {
  network: "base-mainnet",
  vault: "0xabc0000000000000000000000000000000000001",
  freeBalance: 250_000_000n,
  totalGrossWithdrawn: 0n,
  monthStarts: [],
};
const networkPays = (network: string) => network === "base-mainnet";

describe("coverage vault recorded blank, padded or in another case", () => {
  it("counts on its own network", () => {
    const canonical = projectCoverage({ pool, deployments: [{ network: "base-mainnet", vault: vault.vault }], vaults: [vault], networkPays });
    const recorded = projectCoverage({ pool, deployments: [{ network: " Base-Mainnet ", vault: " 0XABC0000000000000000000000000000000000001 " }], vaults: [vault], networkPays });
    expect(recorded).toEqual(canonical);
  });

  it("never counts a blank record", () => {
    const blank = projectCoverage({ pool, deployments: [{ network: " ", vault: " " }], vaults: [{ ...vault, network: "", vault: "" }], networkPays: () => true });
    const none = projectCoverage({ pool, deployments: [], vaults: [vault], networkPays });
    expect(blank).toEqual(none);
  });
});
