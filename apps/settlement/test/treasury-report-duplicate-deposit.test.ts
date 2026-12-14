// spec/settlement/treasuryPools.md, "One report a month shows every pool, what the treasury paid, what outsiders paid and what was awarded and claimed"; spec/settlement/vaultDeposits.md, "A funders read that names a listed deposit continues the list after it"
import { assert, describe, it } from "@effect/vitest";
import { parseTreasuryRegistry, reportMonth, treasuryReport } from "../src/kernels/treasuryReport.ts";

const registry = parseTreasuryRegistry({
  schemaVersion: "1",
  firstMonth: "2027-01",
  treasury: ["0x96028De971a9D37404F5030F6284b40640E2D1a2"],
  teamWallets: [],
  pools: [{ projectId: "alpha", team: false, basis: "outside-match", fromMonth: "2027-01", throughMonth: null, insiders: [] }],
});

let transactions = 0;
function deposit(depositedAt: string, amountBase = "1000000") {
  transactions += 1;
  const transactionId = `0x${transactions.toString(16).padStart(64, "0")}`;
  return {
    id: `robinhood-mainnet:${transactionId}:0`,
    network: "robinhood-mainnet",
    depositor: "0x1111111111111111111111111111111111111111",
    amountBase,
    assetAddress: "0x5fc5360d0400a0fd4f2af552add042d716f1d168",
    assetDecimals: 6,
    depositedAt,
  };
}

function report(deposits: ReadonlyArray<ReturnType<typeof deposit>>) {
  return treasuryReport({
    registry,
    month: reportMonth("2027-02"),
    deposits: [{ projectId: "alpha", pages: [{ projectId: "alpha", deposits, total: deposits.length }] }],
    cycleIndex: { generatedAt: "2027-02-10T00:00:00.000Z", cycles: [] },
  });
}

describe("treasuryReport duplicate deposits", () => {
  it("refuses a full page that names one deposit twice instead of taking the last row", () => {
    const deposits = Array.from({ length: 50 }, () => deposit("2027-01-20T12:00:00.000Z"));
    deposits[49] = { ...deposit("2026-09-01T12:00:00.000Z", "999000000"), id: deposits[0]?.id ?? "" };
    assert.throws(() => report(deposits), /the deposits of alpha name one deposit twice/);
  });

  it("reports distinct deposits on an honest full page", () => {
    const deposits = Array.from({ length: 50 }, () => deposit("2027-01-20T12:00:00.000Z"));
    deposits[49] = deposit("2026-09-01T12:00:00.000Z");
    assert.strictEqual(report(deposits).month, "2027-02");
  });
});
