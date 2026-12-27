// spec/settlement/reviewFund.md, "Term changes start with the next UTC month, and a month settles once from a complete read"
import { assert, describe, it } from "@effect/vitest";
import {
  type ReviewFundGivingReportPayload,
  type ReviewFundMetadataPayload,
  type ReviewFundReceiptPayload,
  computePayoutSourceDigest,
  computeReceiptSha256,
  computeReportSha256,
  verifyGivingReport,
} from "../src/kernels/reviewFundReport.ts";

const fund: ReviewFundMetadataPayload = {
  fundId: "pilot-fund",
  projectId: "demo",
  sponsorName: "Sponsor",
  network: "base-mainnet",
  chain: "base",
  vault: "0x0000000000000000000000000000000000000001",
  assetAddress: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
  assetDecimals: 6,
  createdAt: "2026-12-01T00:00:00.000Z",
};

function reportWith(decidedAt: string): ReviewFundGivingReportPayload {
  const unsignedReceipt: ReviewFundReceiptPayload = {
    sequence: 1,
    repository: "demo/widgets",
    pullNumber: 7,
    outcome: "merged",
    decidedAt,
    authorLogin: "alice",
    deciderGithubId: "101",
    deciderLogin: "bob",
    status: "paid",
    amountBase: "25000000",
    receiptSha256: "",
  };
  const receipt: ReviewFundReceiptPayload = {
    ...unsignedReceipt,
    receiptSha256: computeReceiptSha256(fund, "2027-01", unsignedReceipt),
  };
  const unsignedReport: ReviewFundGivingReportPayload = {
    schemaVersion: "1",
    fund,
    period: "2027-01",
    termsSequence: 1,
    feePerDecisionBase: "25000000",
    maintainerCapBase: "50000000",
    monthlyBudgetBase: "75000000",
    totalPaidBase: "25000000",
    counts: { counted: 1, paid: 1, stoppedAtMaintainerCap: 0, stoppedAtFundBudget: 0, excluded: 0 },
    decisionsSha256: "0".repeat(64),
    reportSha256: "",
    settledAt: "2027-02-02T00:00:00.000Z",
    receipts: [receipt],
    nextAfter: null,
    payouts: [{
      githubUserId: "101",
      githubLogin: "bob",
      decisions: 1,
      paidDecisions: 1,
      grossBase: "25000000",
      feeBase: "500000",
      netBase: "24500000",
      sourceDigest: "",
      state: "paid",
      paidTransaction: `0x${"a".repeat(64)}`,
    }],
  };
  const reportSha256 = computeReportSha256(unsignedReport);
  return {
    ...unsignedReport,
    reportSha256,
    payouts: unsignedReport.payouts.map((payout) => ({
      ...payout,
      sourceDigest: computePayoutSourceDigest(fund.fundId, unsignedReport.period, payout.githubUserId, payout.grossBase, reportSha256),
    })),
  };
}

describe('review fund report decision month verification (spec/settlement/reviewFund.md, "Term changes start with the next UTC month, and a month settles once from a complete read")', () => {
  it("refuses a report receipt whose decidedAt is not a canonical instant in the report month", () => {
    for (const decidedAt of ["2026-12-32T00:00:00.000Z", "2027-01-15", "Jan 15 2027", "2027-01-15T00:00:00.000+05:00"]) {
      const verified = verifyGivingReport(reportWith(decidedAt));
      assert.strictEqual(verified.ok, false, decidedAt);
      assert.isTrue(verified.violations.some((violation) => violation.includes("outside report period")), decidedAt);
    }
  });

  it("accepts a report receipt decided at a canonical instant in the report month", () => {
    const verified = verifyGivingReport(reportWith("2027-01-15T00:00:00.000Z"));
    assert.deepStrictEqual(verified.violations, []);
    assert.strictEqual(verified.ok, true);
  });
});
