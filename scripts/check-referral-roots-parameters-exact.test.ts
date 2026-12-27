import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { checkReferralFiles } from "./check-referral-roots";

// The producer files a positive rate (the initial three-tokens-per-unit rate
// or an owner-set successor) and caps that are exact token counts at the
// filed decimals: poolCap is 2,000,000 tokens and projectCap is 250,000
// tokens (spec/settlement/referralAccrual.md; constants in
// spec/settlement/referrals.md; config.vibe refuses any other pool/project
// cap). A filed month naming any other rate or caps was not produced by it.
const POOL = (2_000_000n * 10n ** 18n).toString();
const PROJECT_CAP = (250_000n * 10n ** 18n).toString();

function filedMonth(parameters: Record<string, unknown>) {
  const file = {
    schema: "slop-referral-accrual-file-v1",
    ruleVersion: "referral-accrual-v1",
    period: "2026-11",
    epoch: 0,
    mode: "dry_run",
    generatedAt: "2026-12-02T00:00:00.000Z",
    runId: "run-1",
    parameters: {
      tokenDecimals: 18,
      windowMonths: 12,
      claimChain: "robinhood",
      ...parameters,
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

test("exact producer caps with a positive rate are accepted", async () => {
  const result = await filedMonth({
    rateBasePerMicro: "1",
    poolBase: POOL,
    projectCapBase: PROJECT_CAP,
  });
  expect(result.files).toHaveLength(1);
});

test("a pool cap that is not 2,000,000 tokens at the filed decimals is refused", async () => {
  await expect(
    filedMonth({
      rateBasePerMicro: "1",
      poolBase: "100",
      projectCapBase: PROJECT_CAP,
    }),
  ).rejects.toThrow("referral_parameters_mismatch");
});

test("a project cap that is not 250,000 tokens at the filed decimals is refused", async () => {
  await expect(
    filedMonth({
      rateBasePerMicro: "1",
      poolBase: POOL,
      projectCapBase: "100",
    }),
  ).rejects.toThrow("referral_parameters_mismatch");
});

test("a zero rate is refused", async () => {
  await expect(
    filedMonth({
      rateBasePerMicro: "0",
      poolBase: POOL,
      projectCapBase: PROJECT_CAP,
    }),
  ).rejects.toThrow("referral_parameters_mismatch");
});
