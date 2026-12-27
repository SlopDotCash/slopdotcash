import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { checkReferralFiles } from "./check-referral-roots";

// One filed month, two counted accruals, two walletless referrers. The
// producer sorts the referrer totals by numeric github id before filing
// (apps/settlement/src/referrals/accrual.vibe referrersOf), so a filed
// month lists its referrers in strictly ascending numeric id order: 9
// before 123, never the reverse.
function filedMonth(referrerIds: string[]) {
  const accrual = (obligationId: string, referrerGithubId: string) => ({
    obligationId,
    projectId: "p1",
    referrerGithubId,
    referrerGithubLogin: `user-${referrerGithubId}`,
    grossBase: "10",
    network: "robinhood-testnet",
    paidTransaction: "0xabc",
    paidObservedAt: "2026-11-15T00:00:00.000Z",
    assetAddress: "0x7e955252e15c84f5768b83c41a71f9eba181802f",
    assetSymbol: "USDG",
    computedBase: "10",
    accruedBase: "10",
    outcome: "accrued",
    reason: null,
  });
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
    accruals: [accrual("o1", "9"), accrual("o2", "123")],
    totals: { poolAccruedBase: "20", treeTotalBase: "0" },
    referrers: referrerIds.map((githubId) => ({
      githubId,
      githubLogin: `user-${githubId}`,
      cumulativeBase: "10",
      wallet: null,
    })),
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

const check = (referrerIds: string[]) =>
  checkReferralFiles({
    origin: "https://slop.cash",
    firstPeriod: "2026-11",
    now: new Date("2026-12-03T00:00:00.000Z"),
    fetch: filedMonth(referrerIds),
  });

test("referrers in ascending numeric github id order are accepted", async () => {
  const result = await check(["9", "123"]);
  expect(result.files.length).toBe(1);
});

test("referrers out of ascending numeric github id order are refused", async () => {
  await expect(check(["123", "9"])).rejects.toThrow(
    "referral_referrer_order",
  );
});
