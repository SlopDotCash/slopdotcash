// spec/settlement/treasuryPools.md, "One report a month shows every pool, what the treasury paid, what outsiders paid and what was awarded and claimed"; spec/settlement/publicRecords.md, "Testnet rows appear only on staging"
import { assert, describe, it } from "@effect/vitest";
import { parseTreasuryRegistry, reportMonth, treasuryReport } from "../src/kernels/treasuryReport.ts";

const citation = 'spec/settlement/treasuryPools.md, "One report a month shows every pool, what the treasury paid, what outsiders paid and what was awarded and claimed"; spec/settlement/publicRecords.md, "Testnet rows appear only on staging"';

const registry = parseTreasuryRegistry({
  schemaVersion: "1",
  firstMonth: "2027-01",
  treasury: ["0x96028De971a9D37404F5030F6284b40640E2D1a2"],
  teamWallets: [],
  pools: [{ projectId: "alpha", team: false, basis: "outside-match", fromMonth: "2027-01", throughMonth: null, insiders: [] }],
});

function deposit(network: string, assetAddress: string, transactionId: string) {
  return {
    id: `${network}:${transactionId}:0`,
    network,
    depositor: "0x1111111111111111111111111111111111111111",
    amountBase: "1000000",
    assetAddress,
    assetDecimals: 6,
    depositedAt: "2027-01-20T12:00:00.000Z",
  };
}

describe("treasuryReport testnet deposits", () => {
  it(`does not price a testnet reference-stablecoin deposit as outside money (${citation})`, () => {
    const report = treasuryReport({
      registry,
      month: reportMonth("2027-02"),
      deposits: [{
        projectId: "alpha",
        pages: [{
          projectId: "alpha",
          deposits: [
            deposit("base-sepolia", "0x036cbd53842c5426634e7929541ec2318f3dcf7e", `0x${"a".repeat(64)}`),
            deposit("robinhood-mainnet", "0x5fc5360d0400a0fd4f2af552add042d716f1d168", `0x${"b".repeat(64)}`),
          ],
          total: 2,
        }],
      }],
      cycleIndex: { generatedAt: "2027-02-10T00:00:00.000Z", cycles: [] },
    });
    assert.strictEqual(report.pools[0]?.outsideMicro, 1_000_000);
    assert.strictEqual(report.pools[0]?.unpriced, 1);
    assert.strictEqual(report.outsideMicro, 1_000_000);
  });
});
