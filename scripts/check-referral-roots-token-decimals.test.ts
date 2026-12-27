import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { checkReferralFiles } from "./check-referral-roots";

// The producer only files tokenDecimals its config accepted: config.vibe
// refuses REFERRAL_TOKEN_DECIMALS unless it is an integer from 0 through 36,
// and accrual.vibe stamps that count (decimalsOf the token unit) into the
// filed parameters via fileBytes.ts. A filed month naming any other value
// was not produced by it, whatever its accruals say.
function filedMonth(tokenDecimals: unknown) {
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
      tokenDecimals,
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
        assetAddress: "0x7e955252e15c84f5768b83c41a71f9eba181802f",
        assetSymbol: "USDG",
        computedBase: "0",
        accruedBase: "0",
        outcome: "held",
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

test("a filed month naming an in-range token decimals count is accepted", async () => {
  for (const tokenDecimals of [0, 18, 36]) {
    const result = await filedMonth(tokenDecimals);
    expect(result.files).toHaveLength(1);
  }
});

test("a filed month naming an impossible token decimals count is refused", async () => {
  for (const tokenDecimals of [37, 999, -1, 1.5, "18", null, undefined]) {
    await expect(filedMonth(tokenDecimals)).rejects.toThrow(
      "referral_token_decimals_invalid",
    );
  }
});
