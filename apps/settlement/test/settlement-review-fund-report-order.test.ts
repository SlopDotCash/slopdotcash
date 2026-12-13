// spec/settlement/reviewFund.md, "Settlement emits one receipt per counted decision, stops cleanly at cap or budget, and totals each maintainer's payouts"; spec/settlement/reviewFund.md, "Term changes start with the next UTC month, and a month settles once from a complete read"
import { assert, describe, it } from "@effect/vitest";
import { poolFeeBase } from "../src/kernels/fees.ts";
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
  decidedAt: string,
  status: ReviewFundReceiptPayload["status"] = "paid",
  pullNumber: number = sequence,
): ReviewFundReceiptPayload => {
  const entry: ReviewFundReceiptPayload = {
    sequence,
    repository: "acme/demo",
    pullNumber,
    outcome: "merged",
    decidedAt,
    authorLogin: `ext${String(sequence)}`,
    deciderGithubId,
    deciderLogin: `user${deciderGithubId}`,
    status,
    amountBase: status === "paid" ? "25000000" : "0",
    receiptSha256: "0".repeat(64),
  };
  return { ...entry, receiptSha256: computeReceiptSha256(fund, period, entry) };
};

const report = (
  receipts: ReadonlyArray<ReviewFundReceiptPayload>,
  settledAt = "2027-02-01T12:00:00.000Z",
): ReviewFundGivingReportPayload => {
  const counts = { counted: receipts.length, paid: 0, stoppedAtMaintainerCap: 0, stoppedAtFundBudget: 0, excluded: 0 };
  let total = 0n;
  const byDecider = new Map<string, { decisions: number; paid: number; gross: bigint }>();
  for (const entry of receipts) {
    if (entry.status === "paid") {
      counts.paid += 1;
      total += BigInt(entry.amountBase);
    } else if (entry.status === "stopped_at_maintainer_cap") counts.stoppedAtMaintainerCap += 1;
    else if (entry.status === "stopped_at_fund_budget") counts.stoppedAtFundBudget += 1;
    else counts.excluded += 1;
    const seen = byDecider.get(entry.deciderGithubId) ?? { decisions: 0, paid: 0, gross: 0n };
    seen.decisions += 1;
    if (entry.status === "paid") {
      seen.paid += 1;
      seen.gross += BigInt(entry.amountBase);
    }
    byDecider.set(entry.deciderGithubId, seen);
  }
  const base: ReviewFundGivingReportPayload = {
    schemaVersion: "1",
    fund,
    period,
    termsSequence: 1,
    feePerDecisionBase: "25000000",
    maintainerCapBase: "50000000",
    monthlyBudgetBase: "75000000",
    totalPaidBase: total.toString(),
    counts,
    decisionsSha256: "b".repeat(64),
    reportSha256: "0".repeat(64),
    settledAt,
    receipts: [...receipts],
    nextAfter: null,
    payouts: [],
  };
  const reportSha256 = computeReportSha256(base);
  const payouts = [...byDecider.entries()]
    .filter(([, seen]) => seen.paid > 0)
    .map(([githubUserId, seen]) => {
      const fee = poolFeeBase(seen.gross, 202701);
      return {
        githubUserId,
        githubLogin: `user${githubUserId}`,
        decisions: seen.decisions,
        paidDecisions: seen.paid,
        grossBase: seen.gross.toString(),
        feeBase: fee.toString(),
        netBase: (seen.gross - fee).toString(),
        sourceDigest: computePayoutSourceDigest(fund.fundId, period, githubUserId, seen.gross.toString(), reportSha256),
        state: "paid" as const,
        paidTransaction: "0xpaidtx01",
      };
    });
  return { ...base, reportSha256, payouts };
};

describe("review fund giving report settlement order", () => {
  it('refuses receipts that pay a later decider ahead of an earlier budget-stopped one (spec/settlement/reviewFund.md, "Settlement emits one receipt per counted decision, stops cleanly at cap or budget, and totals each maintainer\'s payouts")', () => {
    const forged = verifyGivingReport(
      report([
        receipt(1, "102", "2027-01-20T10:00:00.000Z"),
        receipt(2, "101", "2027-01-10T10:00:00.000Z"),
        receipt(3, "103", "2027-01-15T10:00:00.000Z"),
        receipt(4, "104", "2027-01-05T10:00:00.000Z", "stopped_at_fund_budget"),
      ]),
    );
    assert.strictEqual(forged.ok, false);
    assert.strictEqual(forged.checks.sequenceAndUniqueness, false);
    assert.deepStrictEqual(forged.violations, [
      "Receipt #2 is out of settlement order after receipt #1",
      "Receipt #4 is out of settlement order after receipt #3",
    ]);
  });

  it('keeps the same decisions in settlement order verified (spec/settlement/reviewFund.md, "Settlement emits one receipt per counted decision, stops cleanly at cap or budget, and totals each maintainer\'s payouts")', () => {
    const settled = verifyGivingReport(
      report([
        receipt(1, "104", "2027-01-05T10:00:00.000Z"),
        receipt(2, "101", "2027-01-10T10:00:00.000Z"),
        receipt(3, "103", "2027-01-15T10:00:00.000Z"),
        receipt(4, "102", "2027-01-20T10:00:00.000Z", "stopped_at_fund_budget"),
      ]),
    );
    assert.strictEqual(settled.ok, true);
    assert.deepStrictEqual(settled.violations, []);
  });

  it('refuses same-instant receipts whose pull numbers run backwards (spec/settlement/reviewFund.md, "Settlement emits one receipt per counted decision, stops cleanly at cap or budget, and totals each maintainer\'s payouts")', () => {
    const backwards = verifyGivingReport(
      report([
        receipt(1, "101", "2027-01-10T10:00:00.000Z", "paid", 7),
        receipt(2, "102", "2027-01-10T10:00:00.000Z", "paid", 3),
      ]),
    );
    assert.strictEqual(backwards.ok, false);
    assert.deepStrictEqual(backwards.violations, [
      "Receipt #2 is out of settlement order after receipt #1",
    ]);
  });

  it('refuses a report settled before its month closed (spec/settlement/reviewFund.md, "Term changes start with the next UTC month, and a month settles once from a complete read")', () => {
    const early = verifyGivingReport(
      report([receipt(1, "101", "2027-01-10T10:00:00.000Z")], "2027-01-31T23:59:59.999Z"),
    );
    assert.strictEqual(early.ok, false);
    assert.deepStrictEqual(early.violations, [
      'Report settledAt "2027-01-31T23:59:59.999Z" is not a canonical instant at or after the end of 2027-01',
    ]);
  });

  it('refuses a non-canonical settledAt (spec/settlement/reviewFund.md, "Term changes start with the next UTC month, and a month settles once from a complete read")', () => {
    const loose = verifyGivingReport(
      report([receipt(1, "101", "2027-01-10T10:00:00.000Z")], "2027-02-01"),
    );
    assert.strictEqual(loose.ok, false);
    assert.deepStrictEqual(loose.violations, [
      'Report settledAt "2027-02-01" is not a canonical instant at or after the end of 2027-01',
    ]);
  });
});
