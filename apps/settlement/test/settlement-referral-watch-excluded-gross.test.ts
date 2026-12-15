import { assert, describe, it } from "@effect/vitest";
import { indexRows, projectKeys, watchedFile } from "../src/referrals/watchChecks.ts";

function amountsWellFormed(outcome: string, grossBase: unknown): boolean {
  const index = {
    schema: "slop-referral-accrual-index-v1",
    files: [{ epoch: 1, period: "2026-11", url: "files/2026-11", bodySha256: "digest", mode: "live", createdAt: "2026-12-01T01:23:00.000Z", merkleRoot: null, treeTotalBase: "0", leafCount: 0 }],
  };
  const row = indexRows(index, "files")?.[0];
  assert.isDefined(row);
  const body = {
    parameters: { rateBasePerMicro: "1", projectCapBase: "10", poolBase: "10" },
    totals: { poolAccruedBase: "0", treeTotalBase: "0" },
    accruals: [{ obligationId: "obligation-1", outcome, projectId: "project-1", referrerGithubId: "42", grossBase, computedBase: "0", accruedBase: "0" }],
    referrers: [],
  };
  return watchedFile({
    row,
    bodyDigest: "digest",
    headerDigest: "digest",
    body,
    nowMillis: Date.parse("2026-12-02T00:00:00.000Z"),
    eligible: () => undefined,
    projectKey: projectKeys(),
  }).amountsWellFormed;
}

describe("referral watch amounts", () => {
  it(`rejects a malformed gross amount on an excluded accrual, not only on counted ones (spec/settlement/referralWatch.md, "Each public file's bytes, digest, identity, amounts, arithmetic, caps, excluded amounts and wallet pins recompute exactly from its own records")`, () => {
    assert.deepStrictEqual(
      [
        amountsWellFormed("held", "abc"),
        amountsWellFormed("window_closed", "-5"),
        amountsWellFormed("referrer_excluded", "1.5"),
        amountsWellFormed("asset_not_eligible", undefined),
        amountsWellFormed("held", "100"),
        amountsWellFormed("accrued", "100"),
        amountsWellFormed("accrued", "abc"),
      ],
      [false, false, false, false, true, true, false],
    );
  });
});
