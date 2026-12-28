// spec/settlement/treasuryPools.md, "One report a month shows every pool, what the treasury paid, what outsiders paid and what was awarded and claimed"
import { assert, describe, it } from "@effect/vitest";
import { parseTreasuryRegistry, reportMonth, treasuryReport } from "../src/kernels/treasuryReport.ts";

const citation = 'spec/settlement/treasuryPools.md, "One report a month shows every pool, what the treasury paid, what outsiders paid and what was awarded and claimed"';

const registry = parseTreasuryRegistry({
  schemaVersion: "1",
  firstMonth: "2027-01",
  treasury: ["0x96028De971a9D37404F5030F6284b40640E2D1a2"],
  teamWallets: [],
  pools: [{ projectId: "alpha", team: false, basis: "outside-match", fromMonth: "2027-01", throughMonth: null, insiders: [] }],
});

function report(paidMinor: string) {
  return treasuryReport({
    registry,
    month: reportMonth("2027-02"),
    deposits: [{ projectId: "alpha", pages: [{ projectId: "alpha", deposits: [], total: 0 }] }],
    cycleIndex: {
      generatedAt: "2027-02-10T00:00:00.000Z",
      cycles: [{
        projectId: "alpha",
        cycleId: "2027-01",
        kind: "monthly-pool",
        approvedAt: "2027-02-01T00:00:00.000Z",
        reward: { approvedMinor: "5000000", paidMinor },
      }],
    },
  });
}

describe("treasuryReport claimed against awarded", () => {
  it(`refuses a cycle index claiming more than the cycle awarded (${citation})`, () => {
    assert.throws(() => report("5000001"), /the cycle index claims more than the 2027-01 cycle of alpha awarded/);
  });

  it(`reports a cycle claimed up to its award (${citation})`, () => {
    const full = report("5000000");
    assert.strictEqual(full.awardedToDateMicro, 5_000_000);
    assert.strictEqual(full.claimedToDateMicro, 5_000_000);
    assert.strictEqual(report("1000000").claimedToDateMicro, 1_000_000);
  });
});
