import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { checkReferralFiles } from "./check-referral-roots";

// One filed month, one counted accrual whose computed amount is 10, and a
// walletless referrer. The producer's rowConsistent
// (apps/settlement/src/referrals/judge.ts) only stamps outcome "accrued"
// when the full computed amount accrued; a cap-truncated row is stamped
// "project_cap" or "pool_cap" instead. A filed row labelled "accrued"
// with less than its computed amount is not a file the producer wrote.
function filedMonth(outcome: string, projectCap: string, pool: string) {
  const accrued = outcome === "accrued" && projectCap === "100" && pool === "100"
    ? "10"
    : "4";
  const accrual = {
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
  };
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
    accruals: [accrual],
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

test("a fully accrued row and cap-labelled truncated rows are accepted", async () => {
  expect((await check("accrued", "100", "100")).files).toHaveLength(1);
  expect((await check("project_cap", "4", "100")).files).toHaveLength(1);
  expect((await check("pool_cap", "100", "4")).files).toHaveLength(1);
});

test("an accrued row truncated by either cap is refused", async () => {
  await expect(check("accrued", "4", "100")).rejects.toThrow(
    "referral_accrued_outcome_mismatch",
  );
  await expect(check("accrued", "100", "4")).rejects.toThrow(
    "referral_accrued_outcome_mismatch",
  );
});
