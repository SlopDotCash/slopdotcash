// spec/frontend/projections.md, "Slop's pages refuse a withdrawal below the promised amount"
import { describe, expect, it } from "vitest";
import { poolFunding, promisedOwed, type PoolFunding } from "../src/kernels/poolFunding.ts";
const VAULT = "0x4F891b8c3d3fab9150fcdc94176b96863cd02899";
const funded = poolFunding({
  pool: { monthlyPool: true, deployments: [{ network: "base-mainnet", vault: VAULT }], capFor: () => 250_000_000n },
  read: "PoolCurrent",
  vaults: [{ network: "base-mainnet", vault: VAULT.toLowerCase(), freeBalance: 250_000_000n }],
  networkPays: () => true,
  nowMs: Date.parse("2026-11-15T12:00:00Z"),
});
const owedOf = (display: string) => promisedOwed({ ...funded, display } as unknown as PoolFunding);
describe("promised amount recording spelling", () => {
  it("promises a padded funded pool the same as an ordinary one", () => {
    expect(owedOf(" Pool Funded ")).toBe(250_000_000n);
    expect(owedOf("POOL_FUNDED")).toBe(250_000_000n);
    expect(owedOf(" PoolFunded ")).toBe(owedOf("PoolFunded"));
  });
  it("still promises an ordinary pool as before", () => {
    expect(owedOf("PoolFunded")).toBe(250_000_000n);
    expect(owedOf("PointsOnly")).toBeUndefined();
    expect(owedOf("PoolWithdrawn")).toBeUndefined();
  });
});
