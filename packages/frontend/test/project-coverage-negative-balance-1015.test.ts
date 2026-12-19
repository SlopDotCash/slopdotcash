// spec/frontend/projections.md, "Free funds show how many whole months of the current amount they cover"
import { toAmount } from "@repo/settlement/kernels/amounts";
import { describe, expect, it } from "vitest";
import { projectCoverage } from "../src/screens/home/promise.ts";

const pool = { monthlyPool: true, amount: toAmount(100n) } as never;
const deployments = [{ network: "base-mainnet", vault: "0xabc" }];
const coverageWith = (freeBalance: bigint | null) =>
  projectCoverage({ pool, deployments, vaults: [{ network: "base-mainnet", vault: "0xABC", freeBalance }], networkPays: () => true });

describe("project coverage from a vault free balance", () => {
  it("reads a negative free balance as covering nothing, like a zero balance", () => {
    expect(coverageWith(-5n)).toEqual(coverageWith(0n));
  });

  it("still reads a positive free balance", () => {
    expect(coverageWith(250n)).not.toEqual(coverageWith(0n));
  });
});
