// spec/settlement/reviewFund.md, "Settlement emits one receipt per counted decision, stops cleanly at cap or budget, and totals each maintainer's payouts"
import { assert, describe, it } from "@effect/vitest";
import { ordinaryFeeBase } from "../src/kernels/fees.ts";
import {
  computePayoutSourceDigest,
  computeReceiptSha256,
  computeReportSha256,
  type ReviewFundGivingReportPayload,
  type ReviewFundMetadataPayload,
  type ReviewFundReceiptPayload,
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
const fee = "25000000";

const receipt = (sequence: number, status: ReviewFundReceiptPayload["status"]): ReviewFundReceiptPayload => {
  const entry: ReviewFundReceiptPayload = {
    sequence,
    repository: "acme/demo",
    pullNumber: sequence,
    outcome: "merged",
    decidedAt: "2027-01-05T10:00:00.000Z",
    authorLogin: `ext${String(sequence)}`,
    deciderGithubId: "42",
    deciderLogin: "alice",
    status,
    amountBase: status === "paid" ? fee : "0",
    receiptSha256: "0".repeat(64),
  };
  return { ...entry, receiptSha256: computeReceiptSha256(fund, period, entry) };
};

const report = (
  statuses: ReadonlyArray<ReviewFundReceiptPayload["status"]>,
  cap: string,
  budget: string,
): ReviewFundGivingReportPayload => {
  const receipts = statuses.map((status, index) => receipt(index + 1, status));
  const paid = statuses.filter((status) => status === "paid").length;
  const gross = BigInt(fee) * BigInt(paid);
  const base: ReviewFundGivingReportPayload = {
    schemaVersion: "1",
    fund,
    period,
    termsSequence: 1,
    feePerDecisionBase: fee,
    maintainerCapBase: cap,
    monthlyBudgetBase: budget,
    totalPaidBase: gross.toString(),
    counts: {
      counted: statuses.length,
      paid,
      stoppedAtMaintainerCap: statuses.filter((status) => status === "stopped_at_maintainer_cap").length,
      stoppedAtFundBudget: statuses.filter((status) => status === "stopped_at_fund_budget").length,
      excluded: 0,
    },
    decisionsSha256: "b".repeat(64),
    reportSha256: "0".repeat(64),
    settledAt: "2027-02-01T12:00:00.000Z",
    receipts,
    nextAfter: null,
    payouts: [],
  };
  const reportSha256 = computeReportSha256(base);
  const payoutFee = ordinaryFeeBase(gross);
  return {
    ...base,
    reportSha256,
    payouts: paid === 0 ? [] : [{
      githubUserId: "42",
      githubLogin: "alice",
      decisions: statuses.length,
      paidDecisions: paid,
      grossBase: gross.toString(),
      feeBase: payoutFee.toString(),
      netBase: (gross - payoutFee).toString(),
      sourceDigest: computePayoutSourceDigest(fund.fundId, period, "42", gross.toString(), reportSha256),
      state: "paid" as const,
      paidTransaction: "0xpaidtx01",
    }],
  };
};

describe("giving report stopped receipts", () => {
  it("refuses a budget stop that does not bind, even when a later receipt is paid", () => {
    const verified = verifyGivingReport(report(["stopped_at_fund_budget", "paid"], "50000000", "75000000"));
    assert.strictEqual(verified.ok, false);
    assert.strictEqual(verified.checks.monthlyBudget, false);
  });

  it("refuses a maintainer cap stop that does not bind, even when a later receipt is paid", () => {
    const verified = verifyGivingReport(report(["stopped_at_maintainer_cap", "paid"], "50000000", "75000000"));
    assert.strictEqual(verified.ok, false);
    assert.strictEqual(verified.checks.maintainerCap, false);
  });

  it("accepts stops at a cap and budget that actually bind", () => {
    assert.strictEqual(verifyGivingReport(report(["paid", "stopped_at_fund_budget"], "50000000", fee)).ok, true);
    assert.strictEqual(verifyGivingReport(report(["paid", "stopped_at_maintainer_cap"], fee, "75000000")).ok, true);
  });
});
