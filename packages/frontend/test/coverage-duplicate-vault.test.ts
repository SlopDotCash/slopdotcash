// spec/frontend/projections.md, "Free funds show how many whole months of the current amount they cover"
import { fromAmount } from "@repo/settlement/kernels/amounts";
import { describe, expect, it } from "vitest";
import { type FundingVault, poolFunding } from "../src/kernels/poolFunding.ts";
import { projectCoverage } from "../src/screens/home/coverage.ts";

const VAULT = "0x4F891b8c3d3fab9150fcdc94176b96863cd02899";
const deployments = [{ network: "base-mainnet", vault: VAULT }];
const networkPays = () => true;
const read = (freeBalance: bigint | null): FundingVault => ({ network: "base-mainnet", vault: VAULT.toLowerCase(), freeBalance });

function coverageOf(vaults: ReadonlyArray<FundingVault>) {
  const funding = poolFunding({
    pool: { monthlyPool: true, deployments, capFor: () => 100_000_000n },
    read: "PoolCurrent",
    vaults,
    networkPays,
    nowMs: Date.parse("2026-11-15T12:00:00Z"),
  });
  return projectCoverage({ pool: funding.facts, deployments, vaults, networkPays });
}

describe("coverage of a vault listed twice", () => {
  it("reads the first entry, as pool funding does, when a later duplicate is unread", () => {
    const coverage = coverageOf([read(250_000_000n), read(null)]);
    expect(coverage.tag).toBe("Covers");
    if (coverage.tag === "Covers") expect(fromAmount(coverage.months)).toBe(2n);
  });

  it("reads the first entry when a later duplicate carries another balance", () => {
    const coverage = coverageOf([read(250_000_000n), read(900_000_000n)]);
    expect(coverage.tag).toBe("Covers");
    if (coverage.tag === "Covers") expect(fromAmount(coverage.months)).toBe(2n);
  });

  it("shows no coverage when the first entry is unread, as pool funding does", () => {
    expect(coverageOf([read(null), read(250_000_000n)]).tag).toBe("NoCoverage");
  });
});
