// spec/settlement/reviewFund.md, "Story: Pay a flat fee for each qualifying review decision"
import { assert, describe, it } from "@effect/vitest";
import {
  computeReportSha256,
  type ReviewFundGivingReportPayload,
  verifyGivingReport,
} from "../src/kernels/reviewFundReport.ts";

const report = (feePerDecisionBase: string, maintainerCapBase: string, monthlyBudgetBase: string): ReviewFundGivingReportPayload => {
  const base: ReviewFundGivingReportPayload = {
    schemaVersion: "1",
    fund: {
      fundId: "pilot-fund",
      projectId: "demo",
      sponsorName: "Acme Foundation",
      network: "base-sepolia",
      chain: "base",
      vault: "0x555555555555555555555555555555555555abcd",
      assetAddress: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
      assetDecimals: 6,
      createdAt: "2026-12-15T12:00:00.000Z",
    },
    period: "2027-01",
    termsSequence: 1,
    feePerDecisionBase,
    maintainerCapBase,
    monthlyBudgetBase,
    totalPaidBase: "0",
    counts: { counted: 0, paid: 0, stoppedAtMaintainerCap: 0, stoppedAtFundBudget: 0, excluded: 0 },
    decisionsSha256: "b".repeat(64),
    reportSha256: "0".repeat(64),
    settledAt: "2027-02-01T12:00:00.000Z",
    receipts: [],
    nextAfter: null,
    payouts: [],
  };
  return { ...base, reportSha256: computeReportSha256(base) };
};

describe("review fund giving report terms", () => {
  it('refuses terms whose maintainer cap or monthly budget cannot cover one decision fee (spec/settlement/reviewFund.md, "Story: Pay a flat fee for each qualifying review decision")', () => {
    const capBelow = verifyGivingReport(report("25000000", "24999999", "75000000"));
    assert.strictEqual(capBelow.ok, false);
    assert.strictEqual(capBelow.checks.maintainerCap, false);
    assert.strictEqual(capBelow.checks.monthlyBudget, true);
    const budgetBelow = verifyGivingReport(report("25000000", "50000000", "24999999"));
    assert.strictEqual(budgetBelow.ok, false);
    assert.strictEqual(budgetBelow.checks.maintainerCap, true);
    assert.strictEqual(budgetBelow.checks.monthlyBudget, false);
  });

  it('keeps terms covering at least one decision fee verified (spec/settlement/reviewFund.md, "Story: Pay a flat fee for each qualifying review decision")', () => {
    const exact = verifyGivingReport(report("25000000", "25000000", "25000000"));
    assert.strictEqual(exact.ok, true);
    assert.deepStrictEqual(exact.violations, []);
    const inactive = verifyGivingReport(report("0", "0", "0"));
    assert.strictEqual(inactive.ok, true);
    assert.deepStrictEqual(inactive.violations, []);
  });
});
