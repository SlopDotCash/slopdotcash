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

function report(pages: ReadonlyArray<unknown>) {
  return treasuryReport({
    registry,
    month: reportMonth("2027-02"),
    deposits: [{ projectId: "alpha", pages }],
    cycleIndex: { generatedAt: "2027-02-10T00:00:00.000Z", cycles: [] },
  });
}

function fullPage(depositedAt: string, total: number, oldestAt = depositedAt) {
  const deposits = Array.from({ length: 50 }, () => deposit(depositedAt));
  deposits[49] = deposit(oldestAt);
  return page(deposits, total);
}

describe("treasuryReport deposit identity", () => {
  it(`refuses a walk that names one deposit id with two different amounts instead of silently keeping the later record (${citation})`, () => {
    const first = fullPage("2027-01-20T12:00:00.000Z", 120);
    const second = fullPage("2026-12-20T12:00:00.000Z", 120, "2026-09-01T12:00:00.000Z");
    const repeated = first.deposits[0];
    assert.isDefined(repeated);
    second.deposits[0] = { ...repeated, amountBase: "2000000" };
    assert.throws(() => report([first, second]), /name .* with conflicting records while they were being read/);
  });

  it(`still reports an identical overlap and an honest short page (${citation})`, () => {
    const first = fullPage("2027-01-20T12:00:00.000Z", 120);
    const second = fullPage("2026-12-20T12:00:00.000Z", 120, "2026-09-01T12:00:00.000Z");
    const repeated = first.deposits[0];
    assert.isDefined(repeated);
    second.deposits[0] = { ...repeated };
    assert.strictEqual(report([first, second]).month, "2027-02");
    assert.strictEqual(report([page([deposit("2027-01-20T12:00:00.000Z")], 1)]).pools[0]?.outsideMicro, 1_000_000);
  });
});
