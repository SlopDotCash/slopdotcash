import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { checkReferralFiles } from "./check-referral-roots";

// One filed month whose only accrual is excluded (held, zero amounts), so the
// project id check is the only thing that can refuse it. The per-project cap
// in checkReferralFiles is keyed by accrual.projectId, and the producer files
// the canonical project id (projectIdPattern in
// apps/backend/src/projects/owner/definition.ts), so a variant spelling must
// not be accepted as a separate cap key.
function filedMonth(projectId: unknown) {
  const generatedAt = "2026-12-02T00:00:00.000Z";
  const file = {
    schema: "slop-referral-accrual-file-v1",
    ruleVersion: "referral-accrual-v1",
    period: "2026-11",
    epoch: 0,
    mode: "dry_run",
    generatedAt,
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
        projectId,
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
        createdAt: generatedAt,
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

const check = (projectId: unknown) =>
  checkReferralFiles({
    origin: "https://slop.cash",
    firstPeriod: "2026-11",
    now: new Date("2026-12-03T00:00:00.000Z"),
    fetch: filedMonth(projectId),
  });

test("a canonical project id is accepted", async () => {
  const result = await check("p1");
  expect(result.files).toHaveLength(1);
});

test.each(["", "p1 ", "P1", "-p1", "p1-", 123, "a".repeat(44)])(
  "a non-canonical project id %p is refused",
  async (projectId) => {
    await expect(check(projectId)).rejects.toThrow(
      "referral_accrual_project_invalid",
    );
  },
);
