// spec/settlement/reviewFund.md, "Settlement emits one receipt per counted decision, stops cleanly at cap or budget, and totals each maintainer's payouts"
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
    deciderLogin: deciderGithubId === "102" ? "bob" : "alice",
    status,
    amountBase: status === "paid" ? "25000000" : "0",
    receiptSha256: "0".repeat(64),
  };
  return { ...entry, receiptSha256: computeReceiptSha256(fund, period, entry) };
};

const walkReport = (
  receipts: ReadonlyArray<ReviewFundReceiptPayload>,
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
    settledAt: "2027-02-01T12:00:00.000Z",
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
        githubLogin: githubUserId === "102" ? "bob" : "alice",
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

const report = (
  receipts: ReadonlyArray<ReviewFundReceiptPayload>,
  rows: ReadonlyArray<readonly [string, number, string]>,
): ReviewFundGivingReportPayload => {
  const base: ReviewFundGivingReportPayload = {
    schemaVersion: "1",
    fund,
    period,
    termsSequence: 1,
    feePerDecisionBase: "25000000",
    maintainerCapBase: "50000000",
    monthlyBudgetBase: "75000000",
    totalPaidBase: "75000000",
    counts: { counted: 3, paid: 3, stoppedAtMaintainerCap: 0, stoppedAtFundBudget: 0, excluded: 0 },
    decisionsSha256: "b".repeat(64),
    reportSha256: "0".repeat(64),
    settledAt: "2027-02-01T12:00:00.000Z",
    receipts: [...receipts],
    nextAfter: null,
    payouts: [],
  };
  const reportSha256 = computeReportSha256(base);
  const payouts = rows.map(([githubUserId, decisions, grossBase]) => {
    const fee = poolFeeBase(BigInt(grossBase), 202701);
    return {
      githubUserId,
      githubLogin: "alice",
      decisions,
      paidDecisions: decisions,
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

  it(`keeps a report whose cap and budget stops follow the settlement walk verified (spec/settlement/reviewFund.md, "Settlement emits one receipt per counted decision, stops cleanly at cap or budget, and totals each maintainer's payouts")`, () => {
    const walked = verifyGivingReport(
      walkReport([
        receipt(1, "101"),
        receipt(2, "102"),
        receipt(3, "101"),
        receipt(4, "102", "2027-01-05T10:00:00.000Z", "stopped_at_fund_budget"),
        receipt(5, "101", "2027-01-05T10:00:00.000Z", "stopped_at_maintainer_cap"),
      ]),
    );
    assert.strictEqual(walked.ok, true);
    assert.deepStrictEqual(walked.violations, []);
  });

  it(`refuses a budget stop taken while the budget still had room for the fee (spec/settlement/reviewFund.md, "Settlement emits one receipt per counted decision, stops cleanly at cap or budget, and totals each maintainer's payouts")`, () => {
    const forged = verifyGivingReport(
      walkReport([
        receipt(1, "101"),
        receipt(2, "102", "2027-01-05T10:00:00.000Z", "stopped_at_fund_budget"),
        receipt(3, "101"),
        receipt(4, "102"),
        receipt(5, "101", "2027-01-05T10:00:00.000Z", "stopped_at_fund_budget"),
      ]),
    );
    assert.strictEqual(forged.ok, false);
    assert.strictEqual(forged.checks.monthlyBudget, false);
    assert.strictEqual(forged.checks.maintainerCap, false);
    assert.deepStrictEqual(forged.violations, [
      'Receipt #2 status "stopped_at_fund_budget" does not follow the settlement walk: expected "paid"',
      'Receipt #5 status "stopped_at_fund_budget" does not follow the settlement walk: expected "stopped_at_maintainer_cap"',
    ]);
  });

  it(`refuses one decider both excluded and paid in the same period (spec/settlement/reviewFund.md, "Settlement emits one receipt per counted decision, stops cleanly at cap or budget, and totals each maintainer's payouts")`, () => {
    const mixed = verifyGivingReport(
      walkReport([
        receipt(1, "101"),
        receipt(2, "101", "2027-01-05T10:00:00.000Z", "excluded"),
        receipt(3, "102"),
      ]),
    );
    assert.strictEqual(mixed.ok, false);
    assert.strictEqual(mixed.checks.maintainerCap, false);
    assert.deepStrictEqual(mixed.violations, [
      'Receipt #2 excludes decider 101 who already has a non-excluded receipt in 2027-01',
    ]);
  });
});
