// spec/settlement/treasuryPools.md, "One report a month shows every pool, what the treasury paid, what outsiders paid and what was awarded and claimed"; spec/settlement/vaultDeposits.md, "A funders read that names a listed deposit continues the list after it"
import { assert, describe, it } from "@effect/vitest";
import { parseTreasuryRegistry, reportMonth, treasuryReport } from "../src/kernels/treasuryReport.ts";

const citation = 'spec/settlement/treasuryPools.md, "One report a month shows every pool, what the treasury paid, what outsiders paid and what was awarded and claimed"; spec/settlement/vaultDeposits.md, "A funders read that names a listed deposit continues the list after it"';

const registry = parseTreasuryRegistry({
  schemaVersion: "1",
  firstMonth: "2027-01",
  treasury: ["0x96028De971a9D37404F5030F6284b40640E2D1a2"],
  teamWallets: [],
  pools: [{ projectId: "alpha", team: false, basis: "outside-match", fromMonth: "2027-01", throughMonth: null, insiders: [] }],
});

let transactions = 0;
function deposit(depositedAt: string) {
  transactions += 1;
  const transactionId = `0x${transactions.toString(16).padStart(64, "0")}`;
  return {
    id: `robinhood-mainnet:${transactionId}:0`,
    network: "robinhood-mainnet",
    depositor: "0x1111111111111111111111111111111111111111",
    amountBase: "1000000",
    assetAddress: "0x5fc5360d0400a0fd4f2af552add042d716f1d168",
    assetDecimals: 6,
    depositedAt,
  };
}

function page(deposits: ReadonlyArray<ReturnType<typeof deposit>>, total: number) {
  return { projectId: "alpha", deposits, total };
}

function report(pages: ReadonlyArray<unknown>, cycles: ReadonlyArray<unknown> = []) {
  return treasuryReport({
    registry,
    month: reportMonth("2027-02"),
    deposits: [{ projectId: "alpha", pages }],
    cycleIndex: { generatedAt: "2027-02-10T00:00:00.000Z", cycles },
  });
}

const cycle = {
  projectId: "alpha",
  cycleId: "2027-01",
  kind: "monthly-pool",
  approvedAt: "2027-02-01T00:00:00.000Z",
  reward: { approvedMinor: "5000000", paidMinor: "1000000" },
};

function fullPage(depositedAt: string, total: number, oldestAt = depositedAt) {
  const deposits = Array.from({ length: 50 }, () => deposit(depositedAt));
  deposits[49] = deposit(oldestAt);
  return page(deposits, total);
}

describe("treasuryReport deposit page totals", () => {
  it(`refuses a short final page whose full count names deposits the walk never listed (${citation})`, () => {
    assert.throws(() => report([page([deposit("2027-01-20T12:00:00.000Z")], 2)]), /the deposits of alpha were cut short/);
  });

  it(`refuses pages whose full count changed while the walk was reading (${citation})`, () => {
    const first = fullPage("2027-01-20T12:00:00.000Z", 100);
    const second = fullPage("2026-12-20T12:00:00.000Z", 101, "2026-09-01T12:00:00.000Z");
    assert.throws(() => report([first, second]), /the deposits of alpha changed while they were being read/);
  });

  it(`reports an honest short page and an honest walk that stops at the covered window (${citation})`, () => {
    const short = report([page([deposit("2027-01-20T12:00:00.000Z")], 1)]);
    assert.strictEqual(short.pools[0]?.outsideMicro, 1_000_000);
    const walked = report([
      fullPage("2027-01-20T12:00:00.000Z", 120),
      fullPage("2026-12-20T12:00:00.000Z", 120, "2026-09-01T12:00:00.000Z"),
    ]);
    assert.strictEqual(walked.month, "2027-02");
  });

  it(`refuses a cycle index that names one pooled cycle twice instead of counting its award twice (${citation})`, () => {
    const pages = [page([deposit("2027-01-20T12:00:00.000Z")], 1)];
    assert.strictEqual(report(pages, [cycle]).pools[0]?.project, "alpha");
    assert.throws(() => report(pages, [cycle, cycle]), /the cycle index names the 2027-01 cycle of alpha twice/);
    assert.throws(() => report(pages, [cycle, { ...cycle, reward: { approvedMinor: "9000000", paidMinor: "0" } }]), /names the 2027-01 cycle of alpha twice/);
  });

  it(`reports 2000-01, the first month a Period names, instead of throwing on its follow-on window (${citation})`, () => {
    const first = treasuryReport({
      registry,
      month: reportMonth("2000-01"),
      deposits: [{ projectId: "alpha", pages: [page([deposit("2000-01-20T12:00:00.000Z")], 1)] }],
      cycleIndex: { generatedAt: "2000-02-10T00:00:00.000Z", cycles: [] },
    });
    assert.strictEqual(first.month, "2000-01");
    assert.strictEqual(first.firstMonth, "2027-01");
  });

  it(`reports a later month when the programme's first month is 2000-02 (${citation})`, () => {
    const early = parseTreasuryRegistry({
      schemaVersion: "1",
      firstMonth: "2000-02",
      treasury: ["0x96028De971a9D37404F5030F6284b40640E2D1a2"],
      teamWallets: [],
      pools: [{ projectId: "alpha", team: false, basis: "outside-match", fromMonth: "2000-02", throughMonth: null, insiders: [] }],
    });
    const later = treasuryReport({
      registry: early,
      month: reportMonth("2027-02"),
      deposits: [{ projectId: "alpha", pages: [page([], 0)] }],
      cycleIndex: { generatedAt: "2027-02-10T00:00:00.000Z", cycles: [] },
    });
    assert.strictEqual(later.month, "2027-02");
    assert.strictEqual(later.firstMonth, "2000-02");
  });
});
