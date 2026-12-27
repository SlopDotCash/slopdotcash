import { expect, test } from "bun:test";
import { indexRows, projectKeys, watchedFile } from "../src/referrals/watchChecks.ts";

// One filed month whose only accrual carries zero amounts, so the outcome
// vocabulary is the only thing that can refuse it. The producer stamps one
// of three counted outcomes or one of four excluded outcomes
// (spec/settlement/referralWatch.md); anything else is not a file it could
// have written and must not replay as an excluded record.
function watched(outcome: unknown) {
  const body = {
    schema: "slop-referral-accrual-file-v1",
    ruleVersion: "referral-accrual-v1",
    period: "2026-11",
    epoch: 0,
    mode: "dry_run",
    generatedAt: "2026-12-02T00:00:00.000Z",
    parameters: {
      rateBasePerMicro: "1",
      tokenDecimals: 6,
      poolBase: "100",
      projectCapBase: "100",
      claimChain: "robinhood",
    },
    accruals: [
      {
        obligationId: "o1",
        projectId: "p1",
        referrerGithubId: "123",
        grossBase: "10",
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
  const rows = indexRows(
    {
      schema: "slop-referral-accrual-index-v1",
      files: [
        {
          period: "2026-11",
          epoch: 0,
          mode: "dry_run",
          bodySha256: "digest",
          merkleRoot: null,
          treeTotalBase: "0",
          leafCount: 0,
          createdAt: body.generatedAt,
          url: "/api/v1/referrals/accruals/2026-11",
        },
      ],
    },
    "/api/v1/referrals/accruals",
  );
  if (!rows?.[0]) throw new Error("index row missing");
  return watchedFile({
    row: rows[0],
    bodyDigest: "digest",
    headerDigest: "digest",
    body,
    nowMillis: Date.parse("2026-12-03T00:00:00.000Z"),
    eligible: () => undefined,
    projectKey: projectKeys(),
  });
}

test("every producer outcome keeps the file identity", () => {
  for (const outcome of [
    "accrued",
    "project_cap",
    "pool_cap",
    "window_closed",
    "held",
    "referrer_excluded",
    "asset_not_eligible",
  ])
    expect(watched(outcome).identityMatches).toBe(true);
});

test("an outcome the producer never stamps breaks the file identity", () => {
  for (const outcome of ["banana", "Accrued", "held ", "", 0, null, undefined])
    expect(watched(outcome).identityMatches).toBe(false);
});
