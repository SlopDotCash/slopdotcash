// spec/frontend/projections.md, "Free funds show how many whole months of the current amount they cover"
import { describe, expect, it } from "vitest";
import { projectCoverage } from "../../src/screens/home/promise.ts";

const pool = { monthlyPool: true, amount: [100], read: "PoolCurrent" } as never;
const deployments = [{ network: "base-mainnet", vault: "0xabc" }];
const coverageWith = (freeBalance: bigint) =>
  projectCoverage({ pool, deployments, vaults: [{ network: "base-mainnet", vault: "0xabc", freeBalance } as never], networkPays: () => true });

describe("projectCoverage", () => {
  it("reads a negative free balance as no free funds instead of throwing", () => {
    expect(coverageWith(-5n)).toEqual(coverageWith(0n));
  });
});
