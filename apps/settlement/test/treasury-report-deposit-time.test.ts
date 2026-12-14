// spec/settlement/treasuryPools.md, "One report a month shows every pool, what the treasury paid, what outsiders paid and what was awarded and claimed"
import { describe, expect, it } from "vitest";
import { parseTreasuryRegistry, reportMonth, treasuryReport } from "../src/kernels/treasuryReport.ts";

const registry = parseTreasuryRegistry({ schemaVersion: "1", firstMonth: null, treasury: [], teamWallets: [], pools: [] });

function reportWith(depositedAt: string) {
  return treasuryReport({
    registry,
    month: reportMonth("2027-03"),
    deposits: [{
      projectId: "alpha",
      pages: [{
        projectId: "alpha",
        total: 1,
        deposits: [{
          id: "base-mainnet:0xabc:0",
          network: "base-mainnet",
          depositor: "0x1111111111111111111111111111111111111111",
          amountBase: "1000000",
          assetAddress: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
          assetDecimals: 6,
          depositedAt,
        }],
      }],
    }],
    cycleIndex: { generatedAt: "2027-04-01T00:00:00.000Z", cycles: [] },
  });
}

describe('treasury report deposit times (spec/settlement/treasuryPools.md, "One report a month shows every pool, what the treasury paid, what outsiders paid and what was awarded and claimed")', () => {
  it("refuses a deposit time that is not the canonical instant it names", () => {
    for (const depositedAt of ["2027-02-30T00:00:00.000Z", "02/01/2027", "2027-03-01T00:00:00", "2027-03-01T00:00:00.000+05:00", "not-a-time"]) {
      expect(() => reportWith(depositedAt), depositedAt).toThrow(/a deposit of alpha has no valid time/);
    }
  });

  it("accepts a canonical deposit time", () => {
    expect(reportWith("2027-03-01T00:00:00.000Z").month).toBe("2027-03");
  });
});
