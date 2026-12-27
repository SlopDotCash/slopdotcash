import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { checkReferralFiles } from "./check-referral-roots";

// The producer stamps one exact reason per capped or excluded outcome
// (reasonFor in apps/settlement/src/referrals/accrual.vibe): project_cap,
// pool_cap and asset_not_eligible each carry a fixed string, and
// referrer_excluded carries "team account" or "participation ban". A filed
// row with any other reason text was not produced by that code.
function filedMonth(outcome: string, reason: unknown) {
  const counted = outcome === "project_cap" || outcome === "pool_cap";
  const file = {
    schema: "slop-referral-accrual-file-v1",
    ruleVersion: "referral-accrual-v1",
    period: "2026-11",
    epoch: 0,
    mode: "dry_run",
    generatedAt: "2026-12-02T00:00:00.000Z",
    runId: "run-1",
    parameters: {
      rateBasePerMicro: "1",
      tokenDecimals: 18,
      poolBase: outcome === "pool_cap" ? "0" : "100",
      projectCapBase: outcome === "project_cap" ? "0" : "100",
      windowMonths: 12,
      claimChain: "robinhood",
    },
    accruals: [
      {
        obligationId: "o1",
        projectId: "p1",
        referrerGithubId: "123",
        referrerGithubLogin: "referrer",
        grossBase: "10",
        network: "robinhood-testnet",
        paidTransaction: "0xabc",
        paidObservedAt: "2026-11-15T00:00:00.000Z",
        assetAddress: "0x7e955252e15c84f5768b83c41a71f9eba181802f",
        assetSymbol: "USDG",
        computedBase: counted ? "10" : "0",
        accruedBase: "0",
        outcome,
        reason,
      },
    ],
    totals: { poolAccruedBase: "0", treeTotalBase: "0" },
    referrers: counted
      ? [
          {
            githubId: "123",
            githubLogin: "referrer",
            cumulativeBase: "0",
            wallet: null,
          },
        ]
      : [],
    merkle: null,
  };
  const fileText = JSON.stringify(file);
  const digest = createHash("sha256").update(fileText).digest("hex");
  const index = {
    schema: "slop-referral-accrual-index-v1",
    files: [
      {
        period: "2026-11",
        epoch: 0,
        mode: "dry_run",
        bodySha256: digest,
        merkleRoot: null,
        treeTotalBase: "0",
        leafCount: 0,
        createdAt: file.generatedAt,
        url: "/api/v1/referrals/accruals/2026-11",
      },
    ],
  };
  let call = 0;
  return async () =>
    ++call === 1
      ? new Response(JSON.stringify(index))
      : new Response(fileText, { headers: { "x-slop-sha256": digest } });
}

const check = (outcome: string, reason: unknown) =>
  checkReferralFiles({
    origin: "https://slop.cash",
    firstPeriod: "2026-11",
    now: new Date("2026-12-03T00:00:00.000Z"),
    fetch: filedMonth(outcome, reason),
  });

test.each([
  ["project_cap", "project lifetime cap reached"],
  ["pool_cap", "program pool exhausted"],
  [
    "asset_not_eligible",
    "payout asset is not a reference stablecoin of its network",
  ],
  ["referrer_excluded", "team account"],
  ["referrer_excluded", "participation ban"],
])("a %s row with its stamped reason is accepted", async (outcome, reason) => {
  const result = await check(outcome, reason);
  expect(result.files.length).toBe(1);
});

test.each([
  ["project_cap", "cap reached"],
  ["pool_cap", "pool exhausted"],
  ["asset_not_eligible", "asset not eligible"],
  ["referrer_excluded", "excluded"],
  ["project_cap", null],
])("a %s row with reason %p is refused", async (outcome, reason) => {
  await expect(check(outcome, reason)).rejects.toThrow(
    "referral_outcome_reason_exact_mismatch",
  );
});
