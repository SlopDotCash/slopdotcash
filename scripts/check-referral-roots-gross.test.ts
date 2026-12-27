import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { checkReferralFiles } from "./check-referral-roots";

// The producer stores every filed gross under the referral_accruals CHECK
// (migrations/0086_referral_accruals.sql): gross_base GLOB '[1-9]*', digits
// only, at most 39 of them -- the paid payout in 6-decimal stablecoin base
// units. A filed month whose accrual names a zero or wider gross was not
// produced by it, counted or excluded.
function filedMonth(grossBase: unknown, outcome = "held") {
  const counted = outcome !== "held";
  const accrued = outcome === "pool_cap" ? "100" : "0";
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
        grossBase,
        network: "robinhood-testnet",
        paidTransaction: "0xabc",
        paidObservedAt: "2026-11-15T00:00:00.000Z",
        assetAddress: "0x7e955252e15c84f5768b83c41a71f9eba181802f",
        assetSymbol: "USDG",
        computedBase: outcome === "pool_cap" ? String(grossBase) : "0",
        accruedBase: accrued,
        outcome,
        reason: counted ? null : "held",
      },
    ],
    totals: { poolAccruedBase: accrued, treeTotalBase: "0" },
    referrers: counted
      ? [{ githubId: "123", cumulativeBase: accrued, wallet: null }]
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

test("a filed month naming a producer-shaped gross is accepted", async () => {
  for (const grossBase of ["1", "1500000", "9".repeat(39)]) {
    const result = await filedMonth(grossBase);
    expect(result.files).toHaveLength(1);
  }
});

test("a filed month naming an impossible gross is refused", async () => {
  for (const grossBase of ["0", "00", "9".repeat(40), "-5", "1.5", 10, null]) {
    await expect(filedMonth(grossBase)).rejects.toThrow(
      "referral_gross_invalid",
    );
  }
  // Counted rows too: a zero gross accruing zero, and a 40-digit gross
  // capped by the pool, both verified before this check.
  await expect(filedMonth("0", "accrued")).rejects.toThrow(
    "referral_gross_invalid",
  );
  await expect(filedMonth("9".repeat(40), "pool_cap")).rejects.toThrow(
    "referral_gross_invalid",
  );
});
