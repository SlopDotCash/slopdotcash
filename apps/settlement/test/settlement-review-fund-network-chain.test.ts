import { assert, it } from "@effect/vitest";
import { verifyGivingReport } from "../src/kernels/reviewFundReport.ts";

it("a fund whose network and chain disagree does not verify (spec/settlement/reviewFund.md, \"Settlement emits one receipt per counted decision, stops cleanly at cap or budget, and totals each maintainer's payouts\")", () => {
  const report = {
    schemaVersion: "1",
    fund: {
      fundId: "pilot-fund",
      projectId: "demo",
      sponsorName: "Acme Foundation",
      network: "solana-mainnet",
      chain: "base",
      vault: "vault",
      assetAddress: "asset",
      assetDecimals: 6,
      createdAt: "2026-12-15T12:00:00.000Z",
    },
    period: "2027-01",
    termsSequence: 1,
    feePerDecisionBase: "25000000",
    maintainerCapBase: "50000000",
    monthlyBudgetBase: "75000000",
    totalPaidBase: "0",
    nextAfter: null,
    receipts: [],
    payouts: [],
    reportSha256: "0".repeat(64),
  } as Parameters<typeof verifyGivingReport>[0];
  const result = verifyGivingReport(report);
  assert.strictEqual(result.ok, false);
  assert.ok(result.violations.some((violation) => violation.includes("Unsupported network/chain solana-mainnet/base")));
});
