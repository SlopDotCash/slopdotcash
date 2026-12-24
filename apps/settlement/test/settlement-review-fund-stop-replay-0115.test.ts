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

const receipt = (
  sequence: number,
  deciderGithubId: string,
  status: ReviewFundReceiptPayload["status"],
): ReviewFundReceiptPayload => {
  const entry: ReviewFundReceiptPayload = {
    sequence,
    repository: "acme/demo",
    pullNumber: sequence,
    outcome: "merged",
    decidedAt: "2027-01-05T10:00:00.000Z",
    authorLogin: `ext${String(sequence)}`,
    deciderGithubId,
    deciderLogin: "alice",
    status,
    amountBase: status === "paid" ? "25000000" : "0",
    receiptSha256: "0".repeat(64),
  };
  return { ...entry, receiptSha256: computeReceiptSha256(fund, period, entry) };
};

// Fee 25, cap 50, budget 25 (in base units x1e6): the budget covers exactly one fee.
const report = (
  receipts: ReadonlyArray<ReviewFundReceiptPayload>,
  paidDecider: string,
): ReviewFundGivingReportPayload => {
  const base: ReviewFundGivingReportPayload = {
    schemaVersion: "1",
    fund,
    period,
    termsSequence: 1,
    feePerDecisionBase: "25000000",
    maintainerCapBase: "50000000",
    monthlyBudgetBase: "25000000",
    totalPaidBase: "25000000",
    counts: { counted: 2, paid: 1, stoppedAtMaintainerCap: 0, stoppedAtFundBudget: 1, excluded: 0 },
    decisionsSha256: "b".repeat(64),
    reportSha256: "0".repeat(64),
    settledAt: "2027-02-01T12:00:00.000Z",
    receipts: [...receipts],
    nextAfter: null,
    payouts: [],
  };
  const reportSha256 = computeReportSha256(base);
  const grossBase = "25000000";
  const fee = ordinaryFeeBase(BigInt(grossBase));
  return {
    ...base,
    reportSha256,
    payouts: [
      {
        githubUserId: paidDecider,
        githubLogin: "alice",
        decisions: 1,
        paidDecisions: 1,
        grossBase,
        feeBase: fee.toString(),
        netBase: (BigInt(grossBase) - fee).toString(),
        sourceDigest: computePayoutSourceDigest(fund.fundId, period, paidDecider, grossBase, reportSha256),
        state: "paid" as const,
        paidTransaction: "0xpaidtx01",
      },
    ],
  };
};

describe("review fund stop decision replay", () => {
  it('refuses a premature budget stop that pays a later maintainer instead (spec/settlement/reviewFund.md, "Settlement emits one receipt per counted decision, stops cleanly at cap or budget")', () => {
    const swapped = verifyGivingReport(
      report([receipt(1, "101", "stopped_at_fund_budget"), receipt(2, "102", "paid")], "102"),
    );
    assert.strictEqual(swapped.ok, false);
    assert.strictEqual(swapped.checks.monthlyBudget, false);
    assert.deepStrictEqual(swapped.violations, [
      "Receipt #1 (stopped_at_fund_budget) does not match the in-order stop decision (paid)",
    ]);
  });

  it("keeps a report whose budget stop lands on the second decision verified", () => {
    const inOrder = verifyGivingReport(
      report([receipt(1, "101", "paid"), receipt(2, "102", "stopped_at_fund_budget")], "101"),
    );
    assert.strictEqual(inOrder.ok, true);
    assert.deepStrictEqual(inOrder.violations, []);
  });
});
