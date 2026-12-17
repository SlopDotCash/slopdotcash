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
  status: ReviewFundReceiptPayload["status"] = "paid",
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
    status,
    amountBase: status === "paid" ? "25000000" : "0",
    receiptSha256: "0".repeat(64),
  };
  return { ...entry, receiptSha256: computeReceiptSha256(fund, period, entry) };
};

const report = (
  receipts: ReadonlyArray<ReviewFundReceiptPayload>,
  rows: ReadonlyArray<readonly [string, number, number, string]>,
): ReviewFundGivingReportPayload => {
  const base: ReviewFundGivingReportPayload = {
    schemaVersion: "1",
    fund,
    period,
    termsSequence: 1,
    feePerDecisionBase: "25000000",
    maintainerCapBase: "50000000",
    monthlyBudgetBase: "75000000",
    totalPaidBase: rows.reduce((sum, row) => sum + BigInt(row[3]), 0n).toString(),
    counts: {
      counted: receipts.length,
      paid: receipts.filter((entry) => entry.status === "paid").length,
      stoppedAtMaintainerCap: receipts.filter((entry) => entry.status === "stopped_at_maintainer_cap").length,
      stoppedAtFundBudget: receipts.filter((entry) => entry.status === "stopped_at_fund_budget").length,
      excluded: receipts.filter((entry) => entry.status === "excluded").length,
    },
    decisionsSha256: "b".repeat(64),
    reportSha256: "0".repeat(64),
    settledAt: "2027-02-01T12:00:00.000Z",
    receipts: [...receipts],
    nextAfter: null,
    payouts: [],
  };
  const reportSha256 = computeReportSha256(base);
  const payouts = rows.map(([githubUserId, decisions, paidDecisions, grossBase]) => {
    const fee = ordinaryFeeBase(BigInt(grossBase));
    return {
      githubUserId,
      githubLogin: "alice",
      decisions,
      paidDecisions,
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
        ["101", 2, 2, "50000000"],
        ["0101", 1, 1, "25000000"],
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
        ["101", 2, 2, "50000000"],
        ["102", 1, 1, "25000000"],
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
        ["101", 2, 2, "50000000"],
        ["102", 1, 1, "25000000"],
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
          ["101", 2, 2, "50000000"],
          ["102", 1, 1, "25000000"],
        ],
      ),
    );
    assert.strictEqual(outOfMonth.ok, false);
    assert.deepStrictEqual(outOfMonth.violations, [
      'Receipt #3 decidedAt "2026-12-20T10:00:00.000Z" is outside report period "2027-01"',
    ]);
  });

  it('refuses a maintainer-cap stop before the cap is reached (spec/settlement/reviewFund.md, "Settlement emits one receipt per counted decision, stops cleanly at cap or budget, and totals each maintainer\'s payouts")', () => {
    const premature = verifyGivingReport(
      report([receipt(1, "101", undefined, "stopped_at_maintainer_cap")], []),
    );
    assert.strictEqual(premature.ok, false);
    assert.strictEqual(premature.checks.maintainerCap, false);
    assert.deepStrictEqual(premature.violations, [
      "Receipt #1 is stopped_at_maintainer_cap but paying the flat fee would not push maintainer 101 past the maintainer cap",
    ]);
  });

  it('refuses a fund-budget stop before the budget is reached (spec/settlement/reviewFund.md, "Settlement emits one receipt per counted decision, stops cleanly at cap or budget, and totals each maintainer\'s payouts")', () => {
    const premature = verifyGivingReport(
      report([receipt(1, "101", undefined, "stopped_at_fund_budget")], []),
    );
    assert.strictEqual(premature.ok, false);
    assert.strictEqual(premature.checks.monthlyBudget, false);
    assert.deepStrictEqual(premature.violations, [
      "Receipt #1 is stopped_at_fund_budget but paying the flat fee would not push fund spending past the monthly budget",
    ]);
  });

  it('refuses a fund-budget stop when the maintainer cap stops first (spec/settlement/reviewFund.md, "Settlement emits one receipt per counted decision, stops cleanly at cap or budget, and totals each maintainer\'s payouts")', () => {
    const mislabelled = verifyGivingReport(
      report(
        [
          receipt(1, "101"),
          receipt(2, "101"),
          receipt(3, "102"),
          receipt(4, "101", undefined, "stopped_at_fund_budget"),
        ],
        [
          ["101", 3, 2, "50000000"],
          ["102", 1, 1, "25000000"],
        ],
      ),
    );
    assert.strictEqual(mislabelled.ok, false);
    assert.strictEqual(mislabelled.checks.monthlyBudget, false);
    assert.deepStrictEqual(mislabelled.violations, [
      "Receipt #4 is stopped_at_fund_budget but paying the flat fee would push maintainer 101 past the maintainer cap first",
    ]);
  });

  it('keeps genuine cap and budget stops verified (spec/settlement/reviewFund.md, "Settlement emits one receipt per counted decision, stops cleanly at cap or budget, and totals each maintainer\'s payouts")', () => {
    const genuine = verifyGivingReport(
      report(
        [
          receipt(1, "101"),
          receipt(2, "101"),
          receipt(3, "101", undefined, "stopped_at_maintainer_cap"),
          receipt(4, "102"),
          receipt(5, "103", undefined, "stopped_at_fund_budget"),
        ],
        [
          ["101", 3, 2, "50000000"],
          ["102", 1, 1, "25000000"],
        ],
      ),
    );
    assert.strictEqual(genuine.ok, true);
    assert.deepStrictEqual(genuine.violations, []);
  });
});
