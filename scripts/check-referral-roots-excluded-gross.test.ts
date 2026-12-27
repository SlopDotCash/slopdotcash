import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { checkReferralFiles } from "./check-referral-roots";

// One filed month whose only accrual is excluded (zero computed/accrued), so
// the gross amount is the only thing that can refuse it. The producer parses
// every source gross as integer base units before filing any outcome
// (apps/settlement/src/referrals/accrual.vibe), including excluded ones, so a
// non-integer grossBase is not a file this watcher may accept.
function filedMonth(grossBase: unknown, outcome = "held") {
  const file = {
    schema: "slop-referral-accrual-file-v1",
    ruleVersion: "referral-accrual-v1",
    period: "2026-11",
    epoch: 0,
    mode: "dry_run",
    generatedAt: "2026-12-02T00:00:00.000Z",
    parameters: {
      rateBasePerMicro: "0",
      tokenDecimals: 18,
      poolBase: "0",
      projectCapBase: "0",
      windowMonths: 12,
      claimChain: "robinhood",
    },
    accruals: [
      {
        obligationId: "o1",
        projectId: "p1",
        referrerGithubId: "123",
        grossBase,
        network: "base",
        assetAddress: "0x0000000000000000000000000000000000000000",
        assetSymbol: "USDC",
        computedBase: "0",
        accruedBase: "0",
        outcome,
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

const check = (grossBase: unknown, outcome?: string) =>
  checkReferralFiles({
    origin: "https://slop.cash",
    firstPeriod: "2026-11",
    now: new Date("2026-12-03T00:00:00.000Z"),
    fetch: filedMonth(grossBase, outcome),
  });

test("an excluded referral accrual with a non-integer gross is refused", async () => {
  for (const [grossBase, outcome] of [
    ["garbage", "held"],
    ["-5", "held"],
    ["1.5", "held"],
    [1500000, "held"],
    ["", "asset_not_eligible"],
    [" 12", "window_closed"],
  ] as const) {
    await expect(check(grossBase, outcome)).rejects.toThrow(
      "referral_file_amount_invalid",
    );
  }
  const accepted = await check("1500000");
  expect(accepted.files).toHaveLength(1);
});
