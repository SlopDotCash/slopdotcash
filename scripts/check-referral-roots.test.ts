import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { checkReferralFiles } from "./check-referral-roots";

// One filed month whose only accrual is excluded (held, zero amounts), so the
// obligation check is the only thing that can refuse it. The referral watch
// spec (spec/settlement/referralWatch.md) fails an empty obligation as
// ObligationRepeated, exactly like a repeated one.
function filedMonth(obligationId: string) {
  const file = {
    schema: "slop-referral-accrual-file-v1",
    ruleVersion: "referral-accrual-v1",
    period: "2026-11",
    epoch: 0,
    mode: "dry_run",
    generatedAt: "2026-12-02T00:00:00.000Z",
    parameters: {
      rateBasePerMicro: "0",
      tokenDecimals: 6,
      poolBase: "0",
      projectCapBase: "0",
      claimChain: "robinhood",
    },
    accruals: [
      {
        obligationId,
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

test("an empty obligation id is refused, not filed as a first sighting", async () => {
  await expect(
    checkReferralFiles({
      origin: "https://slop.cash",
      firstPeriod: "2026-11",
      now: new Date("2026-12-03T00:00:00.000Z"),
      fetch: filedMonth(""),
    }),
  ).rejects.toThrow("referral_obligation_repeated");
  const accepted = await checkReferralFiles({
    origin: "https://slop.cash",
    firstPeriod: "2026-11",
    now: new Date("2026-12-03T00:00:00.000Z"),
    fetch: filedMonth("o1"),
  });
  expect(accepted.files).toHaveLength(1);
});
