// spec/settlement/reviewFund.md, "Term changes start with the next UTC month, and a month settles once from a complete read"
import { assert, describe, it } from "@effect/vitest";
import {
  type ReviewFundGivingReportPayload,
  type ReviewFundMetadataPayload,
  type ReviewFundReceiptPayload,
  computePayoutSourceDigest,
  computeReceiptSha256,
  computeReportSha256,
  verifyDecisionReceipt,
} from "../src/kernels/reviewFundReport.ts";

const citation = 'spec/settlement/reviewFund.md, "Term changes start with the next UTC month, and a month settles once from a complete read"';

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
      feeBase: "2500000",
      netBase: "22500000",
      sourceDigest: "",
      state: "paid",
      paidTransaction: null,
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

describe("review fund decision month verification", () => {
  it(`refuses a single receipt decided outside its stated month (${citation})`, () => {
    for (const decidedAt of ["2026-12-31T23:59:59.999Z", "2027-02-01T00:00:00.000Z", "2027-01-15", "not-a-time"]) {
      const report = reportWith(decidedAt);
      const receipt = report.receipts[0];
      assert.isDefined(receipt);
      const verified = verifyDecisionReceipt({
        schemaVersion: "1",
        fund,
        period: "2027-01",
        reportSha256: report.reportSha256,
        receipt,
      });
      assert.strictEqual(verified.ok, false, decidedAt);
    }
  });

  it(`refuses a single receipt whose fund chain is not its network's chain (${citation})`, () => {
    const report = reportWith("2027-01-05T10:00:00.000Z");
    const receipt = report.receipts[0];
    assert.isDefined(receipt);
    const verified = verifyDecisionReceipt({
      schemaVersion: "1",
      fund: { ...fund, chain: "solana" },
      period: "2027-01",
      reportSha256: report.reportSha256,
      receipt,
    });
    assert.strictEqual(verified.ok, false);
    assert.deepStrictEqual(verified.violations, [
      'Fund chain "solana" is not the chain of network "base-mainnet"',
    ]);
  });

  it(`accepts a single receipt decided at both edges of its stated month (${citation})`, () => {
    for (const decidedAt of ["2027-01-01T00:00:00.000Z", "2027-01-31T23:59:59.999Z"]) {
      const report = reportWith(decidedAt);
      const receipt = report.receipts[0];
      assert.isDefined(receipt);
      const verified = verifyDecisionReceipt({
        schemaVersion: "1",
        fund,
        period: "2027-01",
        reportSha256: report.reportSha256,
        receipt,
      });
      assert.deepStrictEqual(verified.violations, [], decidedAt);
      assert.strictEqual(verified.ok, true, decidedAt);
    }
  });
});
