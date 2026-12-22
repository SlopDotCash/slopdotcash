// spec/settlement/treasuryPools.md, "One report a month shows every pool, what the treasury paid, what outsiders paid and what was awarded and claimed"
import { describe, expect, it } from "vitest";
import { parseTreasuryRegistry, reportMonth, treasuryReport } from "../src/kernels/treasuryReport.ts";

const treasury = `0x${"a".repeat(40)}`;
const insider = `0x${"b".repeat(40)}`;
const registry = parseTreasuryRegistry({
  schemaVersion: "1",
  firstMonth: "2026-11",
  treasury: [treasury],
  teamWallets: [],
  pools: [{ projectId: "alpha", team: false, basis: "outside-match", fromMonth: "2026-12", throughMonth: null, insiders: [insider] }],
});
const deposit = {
  id: "deposit-1", network: "base-mainnet", depositor: insider, amountBase: "100",
  assetAddress: `0x${"c".repeat(40)}`, assetDecimals: 6, depositedAt: "2026-12-10T00:00:00.000Z",
};
const report = (page: unknown, cycleIndex: unknown) => treasuryReport({
  registry, month: reportMonth("2026-12"),
  deposits: [{ projectId: "alpha", pages: [page] }], cycleIndex,
});

describe("treasury deposit recording spelling", () => {
  it("names a padded treasury deposit and cycle the same as ordinary ones", () => {
    const ordinary = report(
      { projectId: "alpha", deposits: [deposit], total: 1 },
      { generatedAt: "2026-12-31T00:00:00.000Z", cycles: [{ projectId: "alpha", cycleId: "2026-12", kind: "monthly-pool", approvedAt: "2026-12-20T00:00:00.000Z", reward: { approvedMinor: "500", paidMinor: "100" } }] },
    );
    const padded = report(
      { projectId: " ALPHA ", deposits: [{ ...deposit, id: " deposit-1 ", network: " BASE-MAINNET ", depositor: ` ${insider.toUpperCase()} `, amountBase: " 100 ", assetAddress: ` ${deposit.assetAddress.toUpperCase()} `, depositedAt: " 2026-12-10T00:00:00.000Z " }], total: 1 },
      { generatedAt: " 2026-12-31T00:00:00.000Z ", cycles: [{ projectId: " ALPHA ", cycleId: " 2026-12 ", kind: " Monthly-Pool ", approvedAt: " 2026-12-20T00:00:00.000Z ", reward: { approvedMinor: " 500 ", paidMinor: " 100 " } }] },
    );
    expect(padded).toEqual(ordinary);
  });

  it("still names an ordinary treasury deposit as before", () => {
    expect(() => report({ projectId: "beta", deposits: [deposit], total: 1 }, { generatedAt: "2026-12-31T00:00:00.000Z", cycles: [] })).toThrow(RangeError);
  });
});
