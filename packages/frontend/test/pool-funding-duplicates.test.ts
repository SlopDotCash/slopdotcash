// spec/settlement/vaultSnapshots.md, "The first finalized read of each UTC month is recorded once per vault and never changes"
import { describe, expect, it } from "vitest";
import { poolFundingIndexOf } from "../src/reads/funding.vibe";

function vault(periods: string[]) {
  return {
    network: "base-mainnet",
    vault: "0x0000000000000000000000000000000000000001",
    freeBalance: "1000000",
    totalGrossWithdrawn: "0",
    blockTime: "2026-12-01T00:00:00.000Z",
    observedAt: "2026-12-01T00:00:00.000Z",
    monthStarts: periods.map((period) => ({
      period,
      freeBalance: "1000000",
      totalGrossWithdrawn: "0",
      blockTime: "2026-12-01T00:00:00.000Z",
    })),
    openPledgedGross: "0",
    pledges: [],
  };
}

describe("pool funding duplicates", () => {
  it("refuses a vault that names the same month start twice", () => {
    expect(poolFundingIndexOf([{ projectId: "alpha", vaults: [vault(["2026-11", "2026-11"])] }] as never)).toBeUndefined();
  });

  it("refuses an answer that names the same project twice", () => {
    expect(
      poolFundingIndexOf([
        { projectId: "alpha", vaults: [vault(["2026-11"])] },
        { projectId: "alpha", vaults: [vault(["2026-12"])] },
      ] as never),
    ).toBeUndefined();
  });

  it("accepts distinct projects and the same month start on different vaults", () => {
    const index = poolFundingIndexOf([
      { projectId: "alpha", vaults: [vault(["2026-11", "2026-12"]), vault(["2026-11"])] },
      { projectId: "beta", vaults: [vault(["2026-11"])] },
    ] as never);
    expect(index?.size).toBe(2);
    expect(index?.get("alpha")?.length).toBe(2);
  });
});
