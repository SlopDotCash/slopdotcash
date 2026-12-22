// spec/frontend/projections.md, "Pool funding is Funded, Withdrawn or points only"
import { describe, expect, it } from "vitest";
import { networkPays, poolFacts } from "../src/kernels/poolFacts.ts";

const vault = `0x${"ab".repeat(20)}`;
const facts = (network: string, recordedVault: string, read: string) => poolFacts({
  pool: { monthlyPool: true, deployments: [{ network, vault: recordedVault }], capFor: () => 1000n },
  read: read as never,
  vaults: [{ network: "base-mainnet", vault, freeBalance: 500n }],
  pays: () => true,
  nowSeconds: Date.UTC(2026, 11, 15) / 1000,
});

describe("pool vault recording spelling", () => {
  it("names a padded pool vault the same as an ordinary one", () => {
    expect(facts(" BASE-MAINNET ", ` ${vault.toUpperCase()} `, " poolcurrent ")).toEqual(facts("base-mainnet", vault, "PoolCurrent"));
    expect(networkPays(" Base-Sepolia ")).toBe(networkPays("base-sepolia"));
  });

  it("still names an ordinary pool vault as before", () => {
    expect(facts("base-mainnet", vault, "PoolCurrent").freeNow).toEqual([500]);
    expect(facts("base-mainnet", `0x${"cd".repeat(20)}`, "PoolCurrent").freeNow).toEqual([0]);
    expect(networkPays("unknown-mainnet")).toBe(false);
  });
});
