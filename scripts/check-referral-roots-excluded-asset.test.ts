import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { checkReferralFiles } from "./check-referral-roots";

// The producer decides AssetNotEligible first (spec/settlement/
// referralAccrual.md: "Each record's outcome is decided in this order:
// AssetNotEligible for a payout that is not a reference stablecoin;
// ReferrerExcluded ...; Held; WindowClosed"), and stamps the eligible
// asset's symbol (source.vibe: assetSymbol is the eligible symbol, or
// "unknown" only when there is none). So a held, window_closed or
// referrer_excluded row naming an ineligible asset, or the wrong symbol
// for an eligible one, was not produced by it. Counted rows already must
// pass the same eligibleAsset predicate.
const ELIGIBLE = "0x7e955252e15c84f5768b83c41a71f9eba181802f";
const INELIGIBLE = "0x0000000000000000000000000000000000000000";

function filedMonth(outcome: string, assetAddress: string, assetSymbol: string) {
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
      poolBase: "100",
      projectCapBase: "100",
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
        assetAddress,
        assetSymbol,
        computedBase: "0",
        accruedBase: "0",
        outcome,
        reason: "held",
      },
    ],
    totals: { poolAccruedBase: "0", treeTotalBase: "0" },
    referrers: [],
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
  const fetch = async () =>
    ++call === 1
      ? new Response(JSON.stringify(index))
      : new Response(fileText, { headers: { "x-slop-sha256": digest } });
  return checkReferralFiles({
    origin: "https://slop.cash",
    firstPeriod: "2026-11",
    now: new Date("2026-12-03T00:00:00.000Z"),
    fetch,
  });
}

test("an excluded row for an eligible asset with its symbol is accepted", async () => {
  const result = await filedMonth("held", ELIGIBLE, "USDG");
  expect(result.files).toHaveLength(1);
});

test("excluded rows other than asset_not_eligible must name an eligible asset", async () => {
  for (const outcome of ["held", "window_closed", "referrer_excluded"]) {
    await expect(filedMonth(outcome, INELIGIBLE, "unknown")).rejects.toThrow(
      "referral_excluded_asset_mismatch",
    );
  }
});

test("an excluded row must carry the eligible asset's stamped symbol", async () => {
  await expect(filedMonth("held", ELIGIBLE, "USDC")).rejects.toThrow(
    "referral_excluded_asset_mismatch",
  );
});

test("an asset_not_eligible row for an ineligible asset is accepted", async () => {
  const result = await filedMonth("asset_not_eligible", INELIGIBLE, "unknown");
  expect(result.files).toHaveLength(1);
});
