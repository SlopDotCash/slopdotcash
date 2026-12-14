// spec/fees/submissionFeeStandingDeposits.md, "Coverage respects the cap, prior merge, withdrawal wait, and irreversible strikes"
import { describe, expect, it } from "vitest";
import { standingDepositCovers } from "../src/fee/standingRules.ts";

const day = 24 * 60 * 60 * 1000;
const paidAt = Date.parse("2026-01-01T00:00:00.000Z");
const iso = (ms: number) => new Date(ms).toISOString();

function covers(withdrawRequestedAt: string | null, nowMillis: number) {
  return standingDepositCovers({
    deposit: { paidAt: iso(paidAt), withdrawRequestedAt, outcome: null, cancelledAt: null },
    accepted: true,
    mergedOnProject: true,
    openCovered: 0,
    openedAt: iso(paidAt + day),
    nowMillis,
  });
}

describe("standing deposit coverage window", () => {
  it("covers while coverage is live", () => {
    expect(covers(null, paidAt + 2 * day)).toBe(true);
    expect(covers(iso(paidAt + 10 * day), paidAt + 2 * day)).toBe(true);
  });

  it("does not start covering after withdrawal ended coverage, even for a pull request opened before it", () => {
    expect(covers(iso(paidAt + 10 * day), paidAt + 10 * day)).toBe(false);
    expect(covers(iso(paidAt + 10 * day), paidAt + 30 * day)).toBe(false);
  });

  it("does not start covering after the 340-day expiry, even for a pull request opened before it", () => {
    expect(covers(null, paidAt + 340 * day)).toBe(false);
    expect(covers(null, paidAt + 400 * day)).toBe(false);
  });
});
