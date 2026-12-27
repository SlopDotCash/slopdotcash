import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { checkReferralFiles } from "./check-referral-roots";

// Every filed accrual comes from a paid obligation joined to its paid
// payment event on the transaction id (apps/settlement/src/referrals/
// source.vibe: payment_events.transaction_id = payment_obligations.
// paid_transaction, kind 'paid'), and fileBytes.ts stamps that id as
// paidTransaction. A row naming no transaction -- empty, blank, padded or
// missing -- was not produced by it, whatever its outcome.
function filedMonth(paidTransaction: unknown) {
  const file = {
    schema: "slop-referral-accrual-file-v1",
    ruleVersion: "referral-accrual-v1",
    period: "2026-11",
    epoch: 0,
    mode: "dry_run",
    generatedAt: "2026-12-02T00:00:00.000Z",
    runId: "run-1",
    parameters: {
      rateBasePerMicro: "1",
      tokenDecimals: 18,
      poolBase: "100",
      projectCapBase: "100",
      windowMonths: 12,
      claimChain: "robinhood",
    },
    accruals: [
      {
        obligationId: "o1",
        projectId: "p1",
        referrerGithubId: "123",
        referrerGithubLogin: "referrer",
        grossBase: "10",
        network: "robinhood-testnet",
        paidTransaction,
        paidObservedAt: "2026-11-15T00:00:00.000Z",
        assetAddress: "0x7e955252e15c84f5768b83c41a71f9eba181802f",
        assetSymbol: "USDG",
        computedBase: "0",
        accruedBase: "0",
        outcome: "held",
        reason: "held",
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
  const fetch = async () =>
    ++call === 1
      ? new Response(JSON.stringify(index))
      : new Response(fileText, { headers: { "x-slop-sha256": digest } });
  return checkReferralFiles({
    origin: "https://slop.cash",
    firstPeriod: "2026-11",
    now: new Date("2026-12-03T00:00:00.000Z"),
    fetch,
  });
}

test("an accrual naming its paid transaction is accepted", async () => {
  const result = await filedMonth("0xabc");
  expect(result.files).toHaveLength(1);
});

test("an accrual naming no paid transaction is refused", async () => {
  for (const paidTransaction of ["", "  ", "0x abc", undefined, null, 123]) {
    await expect(filedMonth(paidTransaction)).rejects.toThrow(
      "referral_paid_transaction_invalid",
    );
  }
});
