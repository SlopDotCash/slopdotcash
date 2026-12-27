import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { checkReferralFiles } from "./check-referral-roots";

// One filed month whose only accrual is excluded (zero amounts), so the
// outcome/reason check is the only thing that can refuse it. The producer's
// reasonFor (apps/settlement/src/referrals/accrual.vibe) stamps reason null
// only for an accrued outcome; every capped or excluded outcome carries a
// non-empty reason string. A filed accrual that breaks that pairing is not
// a file the producer could have written.
function filedMonth(outcome: string, reason: unknown) {
  const accrual: Record<string, unknown> = {
    obligationId: "o1",
    projectId: "p1",
    referrerGithubId: "123",
    grossBase: "0",
    network: "base",
    assetAddress: "0x0000000000000000000000000000000000000000",
    assetSymbol: "USDC",
    computedBase: "0",
    accruedBase: "0",
    outcome,
  };
  if (reason !== undefined) accrual.reason = reason;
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
    accruals: [accrual],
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
        createdAt: "2026-12-02T00:00:00.000Z",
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

const check = (outcome: string, reason: unknown) =>
  checkReferralFiles({
    origin: "https://slop.cash",
    firstPeriod: "2026-11",
    now: new Date("2026-12-03T00:00:00.000Z"),
    fetch: filedMonth(outcome, reason),
  });

test("an excluded accrual with its producer reason is accepted", async () => {
  const result = await check("held", "held");
  expect(result.files).toHaveLength(1);
});

test.each([
  ["held", null],
  ["held", ""],
  ["held", 123],
  ["held", undefined],
  ["window_closed", null],
  ["referrer_excluded", null],
])("a %s accrual with reason %p is refused", async (outcome, reason) => {
  await expect(check(outcome, reason)).rejects.toThrow(
    "referral_outcome_reason_mismatch",
  );
});
