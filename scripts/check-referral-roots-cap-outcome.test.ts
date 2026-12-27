import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { checkReferralFiles } from "./check-referral-roots";

// The producer stamps the outcome of the cap that actually bound the row
// (nextAccrual in spec/settlement/referralAccrual.md): "accrued" when the
// full computed amount fits, "project_cap" when the amount equals the
// project cap left (including a tie with the pool), and "pool_cap"
// otherwise. A counted row naming another cap was not produced by that
// code, even when its amount and totals replay correctly.
function filedMonth(outcome: string, projectCap: string, pool: string) {
  const accrued = String(
    Math.min(10, Number(projectCap), Number(pool)),
  );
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
      poolBase: pool,
      projectCapBase: projectCap,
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
        computedBase: "10",
        accruedBase: accrued,
        outcome,
        reason:
          outcome === "accrued"
            ? null
            : outcome === "project_cap"
              ? "project lifetime cap reached"
              : "program pool exhausted",
      },
    ],
    totals: { poolAccruedBase: accrued, treeTotalBase: "0" },
    referrers: [
      {
        githubId: "123",
        githubLogin: "referrer",
        cumulativeBase: accrued,
        wallet: null,
      },
    ],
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

const check = (outcome: string, projectCap: string, pool: string) =>
  checkReferralFiles({
    origin: "https://slop.cash",
    firstPeriod: "2026-11",
    now: new Date("2026-12-03T00:00:00.000Z"),
    fetch: filedMonth(outcome, projectCap, pool),
  });

test("the outcome naming the binding cap is accepted", async () => {
  expect((await check("accrued", "100", "100")).files.length).toBe(1);
  expect((await check("project_cap", "4", "100")).files.length).toBe(1);
  expect((await check("pool_cap", "100", "4")).files.length).toBe(1);
  // A tie between the caps is stamped project_cap by the producer.
  expect((await check("project_cap", "4", "4")).files.length).toBe(1);
});

test("an outcome naming a cap that did not bind is refused", async () => {
  await expect(check("pool_cap", "4", "100")).rejects.toThrow(
    "referral_cap_outcome_mismatch",
  );
  await expect(check("project_cap", "100", "4")).rejects.toThrow(
    "referral_cap_outcome_mismatch",
  );
  await expect(check("pool_cap", "4", "4")).rejects.toThrow(
    "referral_cap_outcome_mismatch",
  );
  await expect(check("project_cap", "100", "100")).rejects.toThrow(
    "referral_cap_outcome_mismatch",
  );
});
