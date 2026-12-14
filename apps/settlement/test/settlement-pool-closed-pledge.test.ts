// spec/settlement/monthPledges.md, "Pool funding serves a vault's open total, or none without pledge support, with its pledges above zero from the previous UTC month on and every one still open"
import { assert, describe, it } from "@effect/vitest";
import { fromAmount } from "../src/kernels/amounts.ts";
import { periodContaining, shiftPeriod } from "../src/kernels/calendar.ts";
import { poolFacts } from "../src/kernels/poolFacts.ts";

const vault = "0x4f891b8c3d3fab9150fcdc94176b96863cd02899";
const nowSeconds = Date.parse("2026-12-15T12:00:00Z") / 1000;
const period = periodContaining(nowSeconds);

function pledged(pledges: ReadonlyArray<{ readonly period: typeof period; readonly amount: bigint; readonly open: boolean }>) {
  return fromAmount(poolFacts({
    pool: { monthlyPool: true, deployments: [{ network: "base-sepolia", vault }], capFor: () => 250n },
    read: "PoolCurrent",
    vaults: [{ network: "base-sepolia", vault, freeBalance: 0n, openPledgedGross: 250n, pledges }],
    pays: () => true,
    nowSeconds,
  }).pledged);
}

describe("poolFacts pledged", () => {
  it("counts only open pledges for the current month", () => {
    assert.strictEqual(pledged([{ period, amount: 250n, open: false }]), 0n);
    assert.strictEqual(pledged([
      { period, amount: 250n, open: false },
      { period, amount: 40n, open: true },
      { period: shiftPeriod(period, 1), amount: 999n, open: true },
      { period: shiftPeriod(period, -1), amount: 888n, open: true },
    ]), 40n);
    assert.strictEqual(pledged([{ period, amount: 250n, open: true }]), 250n);
  });
});
