// spec/settlement/monthPledges.md, "Pool funding serves a vault's open total, or none without pledge support, with its pledges above zero from the previous UTC month on and every one still open"
import { describe, expect, it } from "vitest";
import { fromAmount } from "../src/kernels/amounts.ts";
import { periodContaining } from "../src/kernels/calendar.ts";
import { type FactsPledge, poolFacts } from "../src/kernels/poolFacts.ts";

const citation = 'spec/settlement/monthPledges.md, "Pool funding serves a vault\'s open total, or none without pledge support, with its pledges above zero from the previous UTC month on and every one still open"';
const VAULT = "0x4f891b8c3d3fab9150fcdc94176b96863cd02899";
const cap = 250_000_000n;
const nowSeconds = Date.parse("2026-12-15T12:00:00Z") / 1000;
const december = periodContaining(nowSeconds);
const january = periodContaining(Date.parse("2027-01-15T12:00:00Z") / 1000);

const pledged = (pledges: ReadonlyArray<FactsPledge>) =>
  fromAmount(poolFacts({
    pool: { monthlyPool: true, deployments: [{ network: "base-sepolia", vault: VAULT }], capFor: () => cap },
    read: "PoolCurrent",
    vaults: [{ network: "base-sepolia", vault: VAULT, freeBalance: 0n, openPledgedGross: 0n, pledges }],
    pays: () => true,
    nowSeconds,
  }).pledged);

describe("pool facts pledged total", () => {
  it(`a closed pledge for this month does not fund or lock the pool (${citation})`, () => {
    expect(pledged([{ period: december, amount: cap, open: false }])).toBe(0n);
    expect(pledged([{ period: december, amount: cap, open: true }, { period: december, amount: cap, open: false }])).toBe(cap);
  });

  it(`an open pledge for this month still counts, and a later month does not (${citation})`, () => {
    expect(pledged([{ period: december, amount: cap, open: true }])).toBe(cap);
    expect(pledged([{ period: january, amount: cap, open: true }])).toBe(0n);
    expect(pledged([])).toBe(0n);
  });
});
