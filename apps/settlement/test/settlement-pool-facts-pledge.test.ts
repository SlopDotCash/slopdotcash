// spec/settlement/monthPledges.md, "Pool funding serves a vault's open total, or none without pledge support, with its pledges above zero from the previous UTC month on and every one still open"
import { describe, expect, it } from "vitest";
import { fromAmount } from "../src/kernels/amounts.ts";
import { periodContaining } from "../src/kernels/calendar.ts";
import { poolFacts } from "../src/kernels/poolFacts.ts";

const vault = "0x4f891b8c3d3fab9150fcdc94176b96863cd02899";
const cap = 250_000_000n;
const nowSeconds = Date.parse("2026-12-15T12:00:00Z") / 1000;
const december = periodContaining(nowSeconds);

function pledgedWith(open: boolean): bigint {
  const facts = poolFacts({
    pool: { monthlyPool: true, deployments: [{ network: "base-sepolia", vault }], capFor: () => cap },
    read: "PoolCurrent",
    vaults: [{ network: "base-sepolia", vault, freeBalance: 0n, openPledgedGross: cap, pledges: [{ period: december, amount: cap, open }] }],
    pays: () => true,
    nowSeconds,
  });
  return fromAmount(facts.pledged);
}

describe("pool facts pledged total", () => {
  it("counts an open pledge for the current period", () => {
    expect(pledgedWith(true)).toBe(cap);
  });

  it("does not count a closed pledge for the current period", () => {
    expect(pledgedWith(false)).toBe(0n);
  });
});
