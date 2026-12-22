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
  walkGivingReport,
} from "../src/kernels/reviewFundReport.ts";

const fund: ReviewFundMetadataPayload = {
  fundId: "pilot-fund",
  projectId: "demo",
  sponsorName: "Acme Foundation",
  network: "base-mainnet",
  chain: "base",
  vault: "0x555555555555555555555555555555555555abcd",
  assetAddress: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
  assetDecimals: 6,
  createdAt: "2026-12-15T12:00:00.000Z",
};
const period = "2027-01";
const fee = "25000000";

function paidReceipt(sequence: number, githubId: string, login: string, pullNumber: number): ReviewFundReceiptPayload {
  const unsigned: ReviewFundReceiptPayload = {
    sequence,
    repository: "acme/demo",
    pullNumber,
    outcome: sequence === 1 ? "merged" : "closed",
    decidedAt: "2027-01-05T10:00:00.000Z",
    authorLogin: `ext${String(pullNumber)}`,
    deciderGithubId: githubId,
    deciderLogin: login,
    status: "paid",
    amountBase: fee,
    receiptSha256: "",
  };
  return { ...unsigned, receiptSha256: computeReceiptSha256(fund, period, unsigned) };
}

function fullReport(): ReviewFundGivingReportPayload {
  const receipts = [paidReceipt(1, "101", "alice", 11), paidReceipt(2, "102", "bob", 12)];
  const base: ReviewFundGivingReportPayload = {
    schemaVersion: "1",
    fund,
    period,
    termsSequence: 1,
    feePerDecisionBase: fee,
    maintainerCapBase: "50000000",
    monthlyBudgetBase: "75000000",
    totalPaidBase: "50000000",
    counts: { counted: 2, paid: 2, stoppedAtMaintainerCap: 0, stoppedAtFundBudget: 0, excluded: 0 },
    decisionsSha256: "b".repeat(64),
    reportSha256: "",
    settledAt: "2027-02-01T12:00:00.000Z",
    receipts,
    nextAfter: null,
    payouts: [],
  };
  const reportSha256 = computeReportSha256(base);
  const payouts = receipts.map((receipt) => {
    const feeBase = ordinaryFeeBase(BigInt(fee));
    return {
      githubUserId: receipt.deciderGithubId,
      githubLogin: receipt.deciderLogin,
      decisions: 1,
      paidDecisions: 1,
      grossBase: fee,
      feeBase: feeBase.toString(),
      netBase: (BigInt(fee) - feeBase).toString(),
      sourceDigest: computePayoutSourceDigest(fund.fundId, period, receipt.deciderGithubId, fee, reportSha256),
      state: "paid" as const,
      paidTransaction: "0xpaidtx01",
    };
  });
  return { ...base, reportSha256, payouts };
}

function pages(report: ReviewFundGivingReportPayload, second: ReviewFundGivingReportPayload = report) {
  return {
    first: { ...report, receipts: report.receipts.slice(0, 1), nextAfter: 1 },
    second: { ...second, receipts: second.receipts.slice(1), nextAfter: null },
  };
}

function walk(first: ReviewFundGivingReportPayload, second: ReviewFundGivingReportPayload) {
  return walkGivingReport({
    projectId: "demo",
    fundId: "pilot-fund",
    period,
    read: (pathname) => Promise.resolve(pathname.includes("after=1") ? second : first),
  });
}

describe(`review fund giving report pages (spec/settlement/reviewFund.md, "Settlement emits one receipt per counted decision, stops cleanly at cap or budget, and totals each maintainer's payouts")`, () => {
  it("walks and verifies a two-page report whose pages agree", async () => {
    const report = fullReport();
    const { first, second } = pages(report);
    const walked = await walk(first, second);
    assert.strictEqual(walked.receipts.length, 2);
    assert.strictEqual(walked.nextAfter, null);
    const verified = verifyGivingReport(walked);
    assert.deepStrictEqual(verified.violations, []);
    assert.strictEqual(verified.ok, true);
  });

  it("refuses a later page that changes the report header or payouts", async () => {
    const report = fullReport();
    const variants: ReadonlyArray<readonly [string, (page: ReviewFundGivingReportPayload) => ReviewFundGivingReportPayload]> = [
      ["feePerDecisionBase", (page) => ({ ...page, feePerDecisionBase: "10000000" })],
      ["maintainerCapBase", (page) => ({ ...page, maintainerCapBase: "75000000" })],
      ["monthlyBudgetBase", (page) => ({ ...page, monthlyBudgetBase: "100000000" })],
      ["counts", (page) => ({ ...page, counts: { ...page.counts, paid: 1 } })],
      ["decisionsSha256", (page) => ({ ...page, decisionsSha256: "c".repeat(64) })],
      ["settledAt", (page) => ({ ...page, settledAt: "2027-02-02T00:00:00.000Z" })],
      ["fund", (page) => ({ ...page, fund: { ...page.fund, sponsorName: "Another Sponsor" } })],
      ["payouts", (page) => ({ ...page, payouts: page.payouts.map((payout) => ({ ...payout, githubLogin: "mallory" })) })],
    ];
    for (const [field, changed] of variants) {
      const { first, second } = pages(report, changed(report));
      let rejected: unknown;
      try {
        await walk(first, second);
      } catch (error) {
        rejected = error;
      }
      assert.instanceOf(rejected, RangeError, field);
      assert.match(rejected.message, /Giving report changed across receipt pages/u, field);
    }
  });
});
