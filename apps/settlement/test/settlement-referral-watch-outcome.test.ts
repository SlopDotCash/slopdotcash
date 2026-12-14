// spec/settlement/referralWatch.md, "Each public file's bytes, digest, identity, amounts, arithmetic, caps, excluded amounts and wallet pins recompute exactly from its own records"
import { assert, describe, it } from "@effect/vitest";
import { watchedFile } from "../src/referrals/watchChecks.ts";

const citation = 'spec/settlement/referralWatch.md, "Each public file' + "'" + 's bytes, digest, identity, amounts, arithmetic, caps, excluded amounts and wallet pins recompute exactly from its own records"';

function evidence(outcome: string): Parameters<typeof watchedFile>[0] {
  return {
    row: {
      epoch: 1,
      period: 1,
      periodText: "2027-01",
      urlMatches: true,
      bodySha256: "0".repeat(64),
      mode: "live",
      createdAt: "2027-02-01T00:00:00.000Z",
      merkleRoot: null,
      treeTotalBase: "0",
      leafCount: 0,
    },
    body: {
      schema: "slop-referral-accrual-file-v1",
      ruleVersion: "referral-accrual-v1",
      epoch: 1,
      period: "2027-01",
      mode: "live",
      generatedAt: "2027-02-01T00:00:00.000Z",
      parameters: {
        claimChain: "robinhood",
        rateBasePerMicro: "1",
        tokenDecimals: 6,
        poolBase: "100",
        projectCapBase: "100",
        windowMonths: 1,
      },
      totals: { poolAccruedBase: "0", treeTotalBase: "0" },
      accruals: [{
        obligationId: "o1",
        outcome,
        eligible: true,
        projectId: "p",
        referrerGithubId: "1",
        grossBase: "1",
        computedBase: "1",
        accruedBase: "0",
        network: "base",
        assetAddress: "0x0000000000000000000000000000000000000001",
        assetSymbol: "USDC",
      }],
      referrers: [],
      merkle: null,
    },
    bodyDigest: "0".repeat(64),
    headerDigest: "0".repeat(64),
    nowMillis: Date.parse("2027-02-02T00:00:00.000Z"),
    eligible: () => "USDC",
    projectKey: () => 1,
  } as Parameters<typeof watchedFile>[0];
}

describe("settlement referral watch outcome", () => {
  it(`an accrual outcome outside the vocabulary fails the identity check (${citation})`, () => {
    assert.strictEqual(watchedFile(evidence("mystery")).identityMatches, false);
  });

  it(`a held accrual is an excluded record, not an identity mismatch (${citation})`, () => {
    assert.strictEqual(watchedFile(evidence("held")).identityMatches, true);
  });
});
