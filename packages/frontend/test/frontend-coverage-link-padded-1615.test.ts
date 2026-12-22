// spec/frontend/projections.md, "Free funds show how many whole months of the current amount they cover"
import { describe, expect, it } from "vitest";
import type { FundingVault } from "../src/kernels/poolFunding.ts";
import { projectCoverage } from "../src/screens/home/coverage.ts";
import { withoutPrivateQuery } from "../src/screens/inbox/linkSignal.ts";

const pool = { monthlyPool: true, amount: 100_000_000n } as Parameters<typeof projectCoverage>[0]["pool"];
const vault: FundingVault = {
  network: "base-mainnet",
  vault: "0xabc0000000000000000000000000000000000001",
  freeBalance: 250_000_000n,
  totalGrossWithdrawn: 0n,
  monthStarts: [],
};
const networkPays = (network: string) => network === "base-mainnet";

describe("coverage and link recording spelling", () => {
  it("counts a padded deployment on its own network", () => {
    const canonical = projectCoverage({ pool, deployments: [{ network: "base-mainnet", vault: vault.vault }], vaults: [vault], networkPays });
    const recorded = projectCoverage({ pool, deployments: [{ network: " Base-Mainnet ", vault: " 0XABC0000000000000000000000000000000000001 " }], vaults: [vault], networkPays });
    expect(recorded).toEqual(canonical);
    const blank = projectCoverage({ pool, deployments: [{ network: " ", vault: " " }], vaults: [{ ...vault, network: "", vault: "" }], networkPays: () => true });
    expect(blank).toEqual(projectCoverage({ pool, deployments: [], vaults: [vault], networkPays }));
  });

  it("strips a padded or capitalised private query key", () => {
    expect(withoutPrivateQuery("?Case=1&pointsDispute=2&keep=3")).toBe("?keep=3");
    expect(withoutPrivateQuery("? case =1&keep=3")).toBe("?keep=3");
    expect(withoutPrivateQuery(" ?keep=3")).toBe("?keep=3");
    expect(withoutPrivateQuery("?case=1")).toBe("");
  });
});
