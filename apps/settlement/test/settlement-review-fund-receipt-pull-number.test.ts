// spec/settlement/reviewFund.md, "Settlement emits one receipt per counted decision, stops cleanly at cap or budget, and totals each maintainer's payouts"
import { assert, describe, it } from "@effect/vitest";
import { ordinaryFeeBase } from "../src/kernels/fees.ts";
import {
  computePayoutSourceDigest,
  computeReceiptSha256,
  computeReportSha256,
  type ReviewFundDecisionReceiptPayload,
  type ReviewFundGivingReportPayload,
  type ReviewFundMetadataPayload,
  type ReviewFundReceiptPayload,
  verifyDecisionReceipt,
  verifyGivingReport,
} from "../src/kernels/reviewFundReport.ts";

const fund: ReviewFundMetadataPayload = {
  fundId: "pilot-fund",
  projectId: "demo",
  sponsorName: "Acme Foundation",
  network: "base-sepolia",
  chain: "base",
  vault: "0x555555555555555555555555555555555555abcd",
  assetAddress: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
  assetDecimals: 6,
  createdAt: "2026-12-15T12:00:00.000Z",
};
const period = "2027-01";

const receipt = (pullNumber: number): ReviewFundReceiptPayload => {
  const entry: ReviewFundReceiptPayload = {
    sequence: 1,
    repository: "acme/demo",
    pullNumber,
    outcome: "merged",
    decidedAt: "2027-01-05T10:00:00.000Z",
    authorLogin: "ext1",
    deciderGithubId: "101",
    deciderLogin: "alice",
    status: "paid",
    amountBase: "25000000",
    receiptSha256: "0".repeat(64),
  };
  return { ...entry, receiptSha256: computeReceiptSha256(fund, period, entry) };
};

const report = (pullNumber: number): ReviewFundGivingReportPayload => {
  const base: ReviewFundGivingReportPayload = {
    schemaVersion: "1",
    fund,
    period,
    termsSequence: 1,
    feePerDecisionBase: "25000000",
    maintainerCapBase: "50000000",
    monthlyBudgetBase: "75000000",
    totalPaidBase: "25000000",
    counts: { counted: 1, paid: 1, stoppedAtMaintainerCap: 0, stoppedAtFundBudget: 0, excluded: 0 },
    decisionsSha256: "b".repeat(64),
    reportSha256: "0".repeat(64),
    settledAt: "2027-02-01T12:00:00.000Z",
    receipts: [receipt(pullNumber)],
    nextAfter: null,
    payouts: [],
  };
  const reportSha256 = computeReportSha256(base);
  const fee = ordinaryFeeBase(25000000n);
  return {
    ...base,
    reportSha256,
    payouts: [{
      githubUserId: "101",
      githubLogin: "alice",
      decisions: 1,
      paidDecisions: 1,
      grossBase: "25000000",
      feeBase: fee.toString(),
      netBase: (25000000n - fee).toString(),
      sourceDigest: computePayoutSourceDigest(fund.fundId, period, "101", "25000000", reportSha256),
      state: "paid" as const,
      paidTransaction: "0xpaidtx01",
    }],
  };
};

describe("review fund receipt pull number verification", () => {
  it('refuses a giving report whose receipt names no real pull request (spec/settlement/reviewFund.md, "Settlement emits one receipt per counted decision, stops cleanly at cap or budget, and totals each maintainer\'s payouts")', () => {
    for (const pullNumber of [0, -1, 1.5]) {
      const verified = verifyGivingReport(report(pullNumber));
      assert.strictEqual(verified.ok, false);
      assert.strictEqual(verified.checks.sequenceAndUniqueness, false);
      assert.deepStrictEqual(verified.violations, [
        `Receipt #1 pullNumber "${String(pullNumber)}" is not a positive pull request number`,
      ]);
    }
  });

  it('refuses a decision receipt whose pull number is not positive (spec/settlement/reviewFund.md, "Settlement emits one receipt per counted decision, stops cleanly at cap or budget, and totals each maintainer\'s payouts")', () => {
    const payload: ReviewFundDecisionReceiptPayload = {
      schemaVersion: "1",
      fund,
      period,
      reportSha256: "b".repeat(64),
      receipt: receipt(0),
    };
    const verified = verifyDecisionReceipt(payload);
    assert.strictEqual(verified.ok, false);
    assert.deepStrictEqual(verified.violations, [
      'Receipt #1 pullNumber "0" is not a positive pull request number',
    ]);
  });

  it('keeps a report naming a real pull request verified (spec/settlement/reviewFund.md, "Settlement emits one receipt per counted decision, stops cleanly at cap or budget, and totals each maintainer\'s payouts")', () => {
    const verified = verifyGivingReport(report(7));
    assert.strictEqual(verified.ok, true);
    assert.deepStrictEqual(verified.violations, []);
  });
});
