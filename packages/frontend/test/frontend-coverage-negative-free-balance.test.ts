// spec/frontend/projections.md, "Free funds show how many whole months of the current amount they cover"
import { describe, expect, it } from "vitest";
import { funded } from "../src/screens/home/fixtures.ts";
import { projectCoverage } from "../src/screens/home/promise.ts";

const vault = "0x4F891b8c3d3fab9150fcdc94176b96863cd02899";

const coverageOf = (freeBalance: bigint | null) =>
  projectCoverage({
    pool: funded(250_000_000n),
    deployments: [{ network: "base-mainnet", vault }],
    vaults: [{ network: "base-mainnet", vault: vault.toLowerCase(), freeBalance }],
    networkPays: () => true,
  });

describe("project coverage free balance", () => {
  it(`a negative free balance covers no months instead of throwing (spec/frontend/projections.md, "Free funds show how many whole months of the current amount they cover")`, () => {
    expect(coverageOf(-1n)).toEqual(coverageOf(0n));
    expect(coverageOf(-250_000_000n)).toEqual(coverageOf(0n));
  });
});
