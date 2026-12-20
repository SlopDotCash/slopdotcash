// spec/settlement/monthPledges.md, "Pool funding serves a vault's open total, or none without pledge support, with its pledges above zero from the previous UTC month on and every one still open"
import { describe, expect, it } from "vitest";
import type { Period } from "../src/kernels/calendar.ts";
import { poolFacts } from "../src/kernels/poolFacts.ts";

const period = 202612 as Period;

describe("poolFacts pledged total", () => {
  it("counts only open pledges above zero for the period", () => {
    const facts = poolFacts({
      pool: {
        monthlyPool: true,
        deployments: [{ network: "base-mainnet", vault: "0xabc" }],
        capFor: () => 1000n,
      },
      read: "PoolCurrent",
      vaults: [
        {
          network: "base-mainnet",
          vault: "0xabc",
          freeBalance: 0n,
          openPledgedGross: 0n,
          pledges: [
            { period, amount: 500n, open: true },
            { period, amount: 700n, open: false },
            { period, amount: 0n, open: true },
            { period, amount: -50n, open: true },
          ],
        },
      ],
      pays: () => true,
      nowSeconds: Date.UTC(2026, 11, 20) / 1000,
    });
    expect(facts.pledgeSupport).toBe(true);
    expect(facts.pledged).toEqual([500]);
  });
});
