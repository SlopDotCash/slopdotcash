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

function report(assetAddress: string) {
  return treasuryReport({
    registry,
    month: reportMonth("2027-02"),
    deposits: [{
      projectId: "alpha",
      pages: [{
        projectId: "alpha",
        deposits: [{
          id: `robinhood-mainnet:0x${"0".repeat(63)}1:0`,
          network: "robinhood-mainnet",
          depositor: "0x1111111111111111111111111111111111111111",
          amountBase: "1000000",
          assetAddress,
          assetDecimals: 6,
          depositedAt: "2027-01-20T12:00:00.000Z",
        }],
        total: 1,
      }],
    }],
    cycleIndex: { generatedAt: "2027-02-10T00:00:00.000Z", cycles: [] },
  });
}

describe("treasuryReport deposit asset case", () => {
  it(`prices a reference asset spelled with an uppercase 0X prefix (${citation})`, () => {
    assert.strictEqual(report("0x5fc5360d0400a0fd4f2af552add042d716f1d168").pools[0]?.outsideMicro, 1_000_000);
    assert.strictEqual(report("0X5FC5360D0400A0FD4F2AF552ADD042D716F1D168").pools[0]?.outsideMicro, 1_000_000);
  });

  it(`still leaves another asset unpriced (${citation})`, () => {
    assert.strictEqual(report("0X2222222222222222222222222222222222222222").pools[0]?.outsideMicro, 0);
  });
});
