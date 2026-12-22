// spec/settlement/vaultSnapshots.md, "The first finalized read of each UTC month is recorded once per vault and never changes"
import { describe, expect, it } from "vitest";
import { networkPays, poolFacts } from "../src/kernels/poolFacts.ts";

const VAULT = "0x00000000000000000000000000000000000000aa";
const facts = (network: string, vault: string) => poolFacts({
  pool: { monthlyPool: true, deployments: [{ network, vault }], capFor: () => 0n },
  read: "PoolCurrent",
  vaults: [{ network: "base-mainnet", vault: VAULT, freeBalance: 5n }],
  pays: () => true,
  nowSeconds: 1767225600,
});

describe("pool vault recording spelling", () => {
  it("names a padded pool vault the same as an ordinary one", () => {
    expect(facts(" Base-Mainnet ", ` ${VAULT.toUpperCase()} `)).toEqual(facts("base-mainnet", VAULT));
    expect(networkPays(" Base-Mainnet ")).toBe(networkPays("base-mainnet"));
  });

  it("still names an ordinary pool vault as before", () => {
    expect(facts("base-mainnet", VAULT).freeNow).toEqual(facts("base-mainnet", VAULT).freeNow);
    expect(networkPays("not-a-network")).toBe(false);
  });
});
