import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { checkReferralFiles } from "./check-referral-roots";

// freezeMonth (apps/settlement/src/referrals/source.vibe) reads paid rows
// ORDER BY observed_at, obligation id, canonical() requires exactly that
// order, and filingWrites writes the staged rows in that order. Filed
// accruals are therefore strictly increasing in (paidObservedAt,
// obligationId); any other order was not produced by that code, and the
// order matters because caps are allocated row by row.
function filedMonth(rows: [string, string][]) {
  const accruals = rows.map(([obligationId, paidObservedAt]) => ({
    obligationId,
    projectId: "p1",
    referrerGithubId: "123",
    referrerGithubLogin: "referrer",
    grossBase: "10",
    network: "robinhood-testnet",
    paidTransaction: "0xabc",
    paidObservedAt,
    assetAddress: "0x7e955252e15c84f5768b83c41a71f9eba181802f",
    assetSymbol: "USDG",
    computedBase: "10",
    accruedBase: "10",
    outcome: "accrued",
    reason: null,
  }));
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
    accruals,
    totals: { poolAccruedBase: "20", treeTotalBase: "0" },
    referrers: [
      {
        githubId: "123",
        githubLogin: "referrer",
        cumulativeBase: "20",
        wallet: null,
      },
    ],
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
  const fetcher = async () =>
    ++call === 1
      ? new Response(JSON.stringify(index))
      : new Response(fileText, { headers: { "x-slop-sha256": digest } });
  return checkReferralFiles({
    origin: "https://slop.cash",
    firstPeriod: "2026-11",
    now: new Date("2026-12-03T00:00:00.000Z"),
    fetch: fetcher,
  });
}

test("accruals in canonical paid order are accepted", async () => {
  const byTime = await filedMonth([
    ["o2", "2026-11-10T00:00:00.000Z"],
    ["o1", "2026-11-15T00:00:00.000Z"],
  ]);
  expect(byTime.files.length).toBe(1);
  const tieBreak = await filedMonth([
    ["o1", "2026-11-15T00:00:00.000Z"],
    ["o2", "2026-11-15T00:00:00.000Z"],
  ]);
  expect(tieBreak.files.length).toBe(1);
});

test("accruals out of canonical paid order are refused", async () => {
  await expect(
    filedMonth([
      ["o1", "2026-11-15T00:00:00.000Z"],
      ["o2", "2026-11-10T00:00:00.000Z"],
    ]),
  ).rejects.toThrow("referral_accrual_order_invalid");
  await expect(
    filedMonth([
      ["o2", "2026-11-15T00:00:00.000Z"],
      ["o1", "2026-11-15T00:00:00.000Z"],
    ]),
  ).rejects.toThrow("referral_accrual_order_invalid");
});
