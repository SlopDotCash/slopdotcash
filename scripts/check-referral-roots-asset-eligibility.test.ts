import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { checkReferralFiles } from "./check-referral-roots";

// The producer stamps asset_not_eligible only when the payout asset is not
// a reference stablecoin of its network (reasonFor in
// apps/settlement/src/referrals/accrual.vibe). A row carrying that outcome
// for an asset eligibleAsset() accepts, with the symbol it stamps, was not
// produced by that code; counted rows already must pass that predicate.
const ELIGIBLE = "0x7e955252e15c84f5768b83c41a71f9eba181802f";

function filedMonth(outcome: string, assetAddress: string, assetSymbol: string) {
  const counted = outcome === "accrued";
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
        computedBase: counted ? "10" : "0",
        accruedBase: counted ? "10" : "0",
        outcome,
        reason: counted
          ? null
          : "payout asset is not a reference stablecoin of its network",
      },
    ],
    totals: { poolAccruedBase: counted ? "10" : "0", treeTotalBase: "0" },
    referrers: counted
      ? [
          {
            githubId: "123",
            githubLogin: "referrer",
            cumulativeBase: "10",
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

const check = (outcome: string, assetAddress: string, assetSymbol: string) =>
  checkReferralFiles({
    origin: "https://slop.cash",
    firstPeriod: "2026-11",
    now: new Date("2026-12-03T00:00:00.000Z"),
    fetch: filedMonth(outcome, assetAddress, assetSymbol),
  });

test("an asset_not_eligible row for an unknown asset is accepted", async () => {
  const result = await check(
    "asset_not_eligible",
    "0x0000000000000000000000000000000000000001",
    "XXX",
  );
  expect(result.files.length).toBe(1);
});

test("an accrued row for the eligible asset is accepted", async () => {
  const result = await check("accrued", ELIGIBLE, "USDG");
  expect(result.files.length).toBe(1);
});

test("an asset_not_eligible row for the eligible asset is refused", async () => {
  await expect(check("asset_not_eligible", ELIGIBLE, "USDG")).rejects.toThrow(
    "referral_asset_eligibility_mismatch",
  );
});
