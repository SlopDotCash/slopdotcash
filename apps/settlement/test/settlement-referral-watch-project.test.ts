// spec/settlement/referralWatch.md, "Each public file's bytes, digest, identity, amounts, arithmetic, caps, excluded amounts and wallet pins recompute exactly from its own records"
import { assert, describe, it } from "@effect/vitest";
import { indexRows, projectKeys, watchedFile } from "../src/referrals/watchChecks.ts";

const createdAt = "2026-12-01T01:23:00.000Z";

function identityOf(accrual: Record<string, unknown>): boolean {
  const rows = indexRows(
    {
      schema: "slop-referral-accrual-index-v1",
      files: [
        {
          epoch: 0,
          period: "2026-11",
          url: "/files/2026-11",
          bodySha256: "abc",
          mode: "dry_run",
          createdAt,
          merkleRoot: null,
          treeTotalBase: "0",
          leafCount: 0,
        },
      ],
    },
    "/files",
  );
  const row = rows?.[0];
  if (row === undefined) throw new Error("the index row is missing");
  return watchedFile({
    row,
    bodyDigest: "abc",
    headerDigest: "abc",
    body: {
      schema: "slop-referral-accrual-file-v1",
      ruleVersion: "referral-accrual-v1",
      epoch: 0,
      period: "2026-11",
      mode: "dry_run",
      generatedAt: createdAt,
      parameters: { claimChain: "robinhood" },
      accruals: [accrual],
      referrers: [],
      totals: { poolAccruedBase: "0", treeTotalBase: "0" },
      merkle: null,
    },
    nowMillis: Date.parse("2026-12-02T00:00:00.000Z"),
    eligible: () => undefined,
    projectKey: projectKeys(),
  }).identityMatches;
}

describe("referral watch file identity", () => {
  it("accepts an accrual naming its project exactly", () => {
    assert.strictEqual(identityOf({ obligationId: "o1", projectId: "prj_referred" }), true);
  });

  it("refuses an accrual naming no project", () => {
    assert.strictEqual(identityOf({ obligationId: "o1" }), false);
    assert.strictEqual(identityOf({ obligationId: "o1", projectId: null }), false);
    assert.strictEqual(identityOf({ obligationId: "o1", projectId: "" }), false);
  });

  it("refuses a padded project name, which would split the project cap", () => {
    assert.strictEqual(identityOf({ obligationId: "o1", projectId: " prj_referred" }), false);
    assert.strictEqual(identityOf({ obligationId: "o1", projectId: "prj_referred " }), false);
  });
});
