import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { checkReferralFiles } from "./check-referral-roots";

// The producer stamps every filed month with the filing run's id: accrualJobs
// builds `rrun_${randomId()}` and randomId is a random UUIDv4, so a filed
// month whose runId has any other shape was not produced by it. One run may
// file several months under the same id, so only the shape is invariant.
const POOL = (2_000_000n * 10n ** 18n).toString();
const PROJECT_CAP = (250_000n * 10n ** 18n).toString();
const RUN_ID = "rrun_123e4567-e89b-42d3-a456-426614174000";

function filedMonth(runId: unknown) {
  const file = {
    schema: "slop-referral-accrual-file-v1",
    ruleVersion: "referral-accrual-v1",
    period: "2026-11",
    epoch: 0,
    mode: "dry_run",
    generatedAt: "2026-12-02T00:00:00.000Z",
    runId,
    parameters: {
      rateBasePerMicro: "1",
      tokenDecimals: 18,
      poolBase: POOL,
      projectCapBase: PROJECT_CAP,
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

test("a producer run id is accepted", async () => {
  const result = await filedMonth(RUN_ID);
  expect(result.files).toHaveLength(1);
});

test("a run id without the rrun_ prefix is refused", async () => {
  await expect(
    filedMonth("123e4567-e89b-42d3-a456-426614174000"),
  ).rejects.toThrow("referral_file_identity_mismatch");
});

test("a free-form run id is refused", async () => {
  await expect(filedMonth("run-1")).rejects.toThrow(
    "referral_file_identity_mismatch",
  );
});

test("a non-v4 uuid run id is refused", async () => {
  await expect(
    filedMonth("rrun_123e4567-e89b-12d3-a456-426614174000"),
  ).rejects.toThrow("referral_file_identity_mismatch");
});
