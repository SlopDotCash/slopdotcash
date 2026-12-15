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
  decidedAt = "2027-01-05T10:00:00.000Z",
): ReviewFundReceiptPayload => {
  const entry: ReviewFundReceiptPayload = {
    sequence,
    repository: "acme/demo",
    pullNumber: sequence,
    outcome: "merged",
    decidedAt,
    authorLogin: `ext${String(sequence)}`,
    deciderGithubId,
    deciderLogin: "alice",
    status: "paid",
    amountBase: "25000000",
    receiptSha256: "0".repeat(64),
  };
  return { ...entry, receiptSha256: computeReceiptSha256(fund, period, entry) };
};

const report = (
  receipts: ReadonlyArray<ReviewFundReceiptPayload>,
  rows: ReadonlyArray<readonly [string, number, string, (number | undefined)?]>,
  overrides?: {
    readonly totalPaidBase: string;
    readonly counts: ReviewFundGivingReportPayload["counts"];
  },
): ReviewFundGivingReportPayload => {
  const base: ReviewFundGivingReportPayload = {
    schemaVersion: "1",
    fund,
    period,
    termsSequence: 1,
    feePerDecisionBase: "25000000",
    maintainerCapBase: "50000000",
    monthlyBudgetBase: "75000000",
    totalPaidBase: overrides?.totalPaidBase ?? "75000000",
    counts: overrides?.counts ?? { counted: 3, paid: 3, stoppedAtMaintainerCap: 0, stoppedAtFundBudget: 0, excluded: 0 },
    decisionsSha256: "b".repeat(64),
    reportSha256: "0".repeat(64),
    settledAt: "2027-02-01T12:00:00.000Z",
    receipts: [...receipts],
    nextAfter: null,
    payouts: [],
  };
  const reportSha256 = computeReportSha256(base);
  const payouts = rows.map(([githubUserId, decisions, grossBase, paidDecisions]) => {
    const fee = ordinaryFeeBase(BigInt(grossBase));
    return {
      githubUserId,
      githubLogin: "alice",
      decisions,
      paidDecisions: paidDecisions ?? decisions,
      grossBase,
      feeBase: fee.toString(),
      netBase: (BigInt(grossBase) - fee).toString(),
      sourceDigest: computePayoutSourceDigest(fund.fundId, period, githubUserId, grossBase, reportSha256),
      state: "paid" as const,
      paidTransaction: "0xpaidtx01",
    };
  });
  return { ...base, reportSha256, payouts };
};

describe("review fund giving report verification", () => {
  it('refuses one maintainer split across a non-canonical GitHub id spelling past the cap (spec/settlement/reviewFund.md, "Story: Pay a flat fee for each qualifying review decision")', () => {
    const split = verifyGivingReport(
      report([receipt(1, "101"), receipt(2, "101"), receipt(3, "0101")], [
        ["101", 2, "50000000"],
        ["0101", 1, "25000000"],
      ]),
    );
    assert.strictEqual(split.ok, false);
    assert.strictEqual(split.checks.maintainerCap, false);
    assert.deepStrictEqual(split.violations, [
      'Receipt #3 deciderGithubId "0101" is not a canonical GitHub id',
      'Payout githubUserId "0101" is not a canonical GitHub id',
    ]);
  });

  it('keeps a canonical report at the cap verified (spec/settlement/reviewFund.md, "Story: Pay a flat fee for each qualifying review decision")', () => {
    const canonical = verifyGivingReport(
      report([receipt(1, "101"), receipt(2, "101"), receipt(3, "102")], [
        ["101", 2, "50000000"],
        ["102", 1, "25000000"],
      ]),
    );
    assert.strictEqual(canonical.ok, true);
    assert.deepStrictEqual(canonical.violations, []);
  });

  it('refuses one pull request paid twice under a case-variant repository name (spec/settlement/reviewFund.md, "Story: Pay a flat fee for each qualifying review decision")', () => {
    const duplicateEntry = { ...receipt(2, "101"), repository: "Acme/Demo", pullNumber: 1 };
    const duplicate = { ...duplicateEntry, receiptSha256: computeReceiptSha256(fund, period, duplicateEntry) };
    const twice = verifyGivingReport(
      report([receipt(1, "101"), duplicate, receipt(3, "102")], [
        ["101", 2, "50000000"],
        ["102", 1, "25000000"],
      ]),
    );
    assert.strictEqual(twice.ok, false);
    assert.strictEqual(twice.checks.sequenceAndUniqueness, false);
    assert.deepStrictEqual(twice.violations, ["Duplicate receipt for acme/demo#1"]);
  });

  it('refuses a receipt decided outside the report month (spec/settlement/reviewFund.md, "Story: Pay a flat fee for each qualifying review decision")', () => {
    const outOfMonth = verifyGivingReport(
      report(
        [
          receipt(1, "101"),
          receipt(2, "101"),
          receipt(3, "102", "2026-12-20T10:00:00.000Z"),
        ],
        [
          ["101", 2, "50000000"],
          ["102", 1, "25000000"],
        ],
      ),
    );
    assert.strictEqual(outOfMonth.ok, false);
    assert.deepStrictEqual(outOfMonth.violations, [
      'Receipt #3 decidedAt "2026-12-20T10:00:00.000Z" is outside report period "2027-01"',
    ]);
  });

  it('refuses a report that pays a decider it also excludes in the same month (spec/settlement/reviewFund.md, "Settlement emits one receipt per counted decision, stops cleanly at cap or budget, and totals each maintainer\'s payouts")', () => {
    const excludedEntry = { ...receipt(1, "101"), status: "excluded" as const, amountBase: "0" };
    const excluded = { ...excludedEntry, receiptSha256: computeReceiptSha256(fund, period, excludedEntry) };
    const mixed = verifyGivingReport(
      report(
        [excluded, receipt(2, "101")],
        [["101", 2, "25000000", 1]],
        {
          totalPaidBase: "25000000",
          counts: { counted: 2, paid: 1, stoppedAtMaintainerCap: 0, stoppedAtFundBudget: 0, excluded: 1 },
        },
      ),
    );
    assert.strictEqual(mixed.ok, false);
    assert.strictEqual(mixed.checks.payouts, false);
    assert.deepStrictEqual(mixed.violations, ["Excluded maintainer 101 also has a paid receipt"]);
  });
});
