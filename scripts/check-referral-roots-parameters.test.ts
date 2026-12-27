import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { checkReferralFiles } from "./check-referral-roots";

// One filed month whose only accrual is excluded (held, zero amounts), so the
// parameter identity check is the only thing that can refuse it. The producer
// only files tokenDecimals as an integer from 0 through 36 and a twelve-month
// window (apps/settlement/src/referrals/config.vibe), so anything else is not
// a file this watcher may accept as identified.
function filedMonth(parameters: Record<string, unknown>) {
  const file = {
    schema: "slop-referral-accrual-file-v1",
    ruleVersion: "referral-accrual-v1",
    period: "2026-11",
    epoch: 0,
    mode: "dry_run",
    generatedAt: "2026-12-02T00:00:00.000Z",
    parameters,
    accruals: [
      {
        obligationId: "o1",
        projectId: "p1",
        referrerGithubId: "123",
        grossBase: "0",
        network: "base",
        assetAddress: "0x0000000000000000000000000000000000000000",
        assetSymbol: "USDC",
        computedBase: "0",
        accruedBase: "0",
        outcome: "held",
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
  return async () =>
    ++call === 1
      ? new Response(JSON.stringify(index))
      : new Response(fileText, { headers: { "x-slop-sha256": digest } });
}

const valid = {
  rateBasePerMicro: "0",
  tokenDecimals: 18,
  poolBase: "0",
  projectCapBase: "0",
  windowMonths: 12,
  claimChain: "robinhood",
};
const check = (parameters: Record<string, unknown>) =>
  checkReferralFiles({
    origin: "https://slop.cash",
    firstPeriod: "2026-11",
    now: new Date("2026-12-03T00:00:00.000Z"),
    fetch: filedMonth(parameters),
  });

test("referral parameters outside the producer range are refused", async () => {
  for (const parameters of [
    { ...valid, tokenDecimals: -1 },
    { ...valid, tokenDecimals: 999 },
    { ...valid, tokenDecimals: "18" },
    { ...valid, tokenDecimals: 18.5 },
    { ...valid, windowMonths: 0 },
    { ...valid, windowMonths: "12" },
  ]) {
    await expect(check(parameters)).rejects.toThrow(
      "referral_file_identity_mismatch",
    );
  }
  const accepted = await check(valid);
  expect(accepted.files).toHaveLength(1);
});
