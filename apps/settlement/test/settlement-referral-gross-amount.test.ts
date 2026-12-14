// spec/settlement/referralWatch.md, "Each public file's bytes, digest, identity, amounts, arithmetic, caps, excluded amounts and wallet pins recompute exactly from its own records"
import { assert, describe, it } from "@effect/vitest";
import { watchedFile } from "../src/referrals/watchChecks.ts";

function amountsWellFormed(accrual: Record<string, unknown>) {
  return watchedFile({
    row: {
      epoch: 0,
      period: 24322,
      periodText: "2026-11",
      urlMatches: true,
      bodySha256: "0".repeat(64),
      mode: "live",
      createdAt: "2026-12-01T00:00:00.000Z",
      merkleRoot: "",
      treeTotalBase: "0",
      leafCount: 0,
    },
    bodyDigest: "0".repeat(64),
    headerDigest: "0".repeat(64),
    body: {
      parameters: { rateBasePerMicro: "0", projectCapBase: "0", poolBase: "0" },
      totals: { poolAccruedBase: "0", treeTotalBase: "0" },
      accruals: [accrual],
      referrers: [],
    },
    nowMillis: Date.parse("2026-12-02T00:00:00.000Z"),
    eligible: () => undefined,
    projectKey: () => 1,
  }).amountsWellFormed;
}

describe("referral watchedFile amounts", () => {
  it("validates grossBase on excluded accruals as well as counted accruals", () => {
    const held = { outcome: "held", accruedBase: "0", computedBase: "0", grossBase: "1.5" };
    assert.strictEqual(amountsWellFormed(held), false);
    assert.strictEqual(amountsWellFormed({ ...held, grossBase: "10" }), true);
    assert.strictEqual(amountsWellFormed({ ...held, outcome: "accrued" }), false);
    assert.strictEqual(amountsWellFormed({ ...held, grossBase: "10", computedBase: "x" }), false);
  });
});
