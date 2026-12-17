import { assert, describe, it } from "@effect/vitest";
import { parseTreasuryRegistry, reportMonth, treasuryReport } from "../src/kernels/treasuryReport.ts";
const registry = parseTreasuryRegistry({
  schemaVersion: "1",
  firstMonth: "2027-01",
  treasury: ["0x96028De971a9D37404F5030F6284b40640E2D1a2"],
  teamWallets: [],
  pools: [{ projectId: "alpha", team: false, basis: "outside-match", fromMonth: "2027-01", throughMonth: null, insiders: [] }],
});
const deposit = {
  id: "robinhood-mainnet:0x01:0", network: "robinhood-mainnet",
  depositor: "0x1111111111111111111111111111111111111111", amountBase: "1000000",
  assetAddress: "0x5fc5360d0400a0fd4f2af552add042d716f1d168", assetDecimals: 6,
  depositedAt: "2027-01-20T12:00:00.000Z",
};
const report = (deposits: ReadonlyArray<typeof deposit>) => treasuryReport({
  registry, month: reportMonth("2027-02"),
  deposits: [{ projectId: "alpha", pages: [{ projectId: "alpha", deposits, total: 1 }] }],
  cycleIndex: { generatedAt: "2027-02-10T00:00:00.000Z", cycles: [] },
});
describe("treasury duplicate deposit", () => {
  it("deposits naming one deposit twice do not report", () => {
    assert.throws(() => report([deposit, deposit]), /name a deposit twice/);
    assert.strictEqual(report([deposit]).month, "2027-02");
  });
});
