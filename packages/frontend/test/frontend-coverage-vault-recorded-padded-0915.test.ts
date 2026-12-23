// spec/frontend/projections.md, "Free funds show how many whole months of the current amount they cover"
import { describe, expect, it } from "vitest";
import { projectCoverage } from "../src/screens/home/coverage.ts";
type CoverageInput = Parameters<typeof projectCoverage>[0];
const pool = { monthlyPool: true, amount: 100_000_000n } as unknown as CoverageInput["pool"];
const deployments = [{ network: "base-sepolia", vault: "0xAbC" }];
const networkPays = (network: string): boolean => network === "base-sepolia";
const coverageOf = (vaults: CoverageInput["vaults"]) => projectCoverage({ pool, deployments, vaults, networkPays });
describe("coverage vault recording spelling", () => {
  it("names a padded vault recording the same as an ordinary one", () => {
    const ordinary = coverageOf([{ network: "base-sepolia", vault: "0xabc", freeBalance: 300_000_000n }] as unknown as CoverageInput["vaults"]);
    const padded = coverageOf([{ network: " Base_Sepolia ", vault: " 0XABC ", freeBalance: 300_000_000n }] as unknown as CoverageInput["vaults"]);
    expect(padded).toEqual(ordinary);
  });
  it("still names an ordinary vault recording as before", () => {
    const ordinary = coverageOf([{ network: "base-sepolia", vault: "0xabc", freeBalance: 300_000_000n }] as unknown as CoverageInput["vaults"]);
    const other = coverageOf([{ network: "solana-devnet", vault: "0xabc", freeBalance: 300_000_000n }] as unknown as CoverageInput["vaults"]);
    expect(other).not.toEqual(ordinary);
    expect(coverageOf([])).not.toEqual(ordinary);
  });
});
