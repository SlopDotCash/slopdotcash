import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { checkReferralFiles } from "./check-referral-roots";

// One filed month whose accruals are excluded (held, zero amounts), so the
// paid-observed check is the only thing that can refuse it. The producer
// freezes a month from payouts observed in [period start, period end) as
// exact UTC instants, in canonical (paidObservedAt, obligationId) order
// (apps/settlement/src/referrals/source.vibe freezeMonth/canonical,
// periods.ts calendarDate), so anything else is not a filed snapshot.
function filedMonth(paid: [string, unknown][]) {
  const file = {
    schema: "slop-referral-accrual-file-v1",
    ruleVersion: "referral-accrual-v1",
    period: "2026-11",
    epoch: 0,
    mode: "dry_run",
    generatedAt: "2026-12-02T00:00:00.000Z",
    runId: "run-1",
    parameters: {
      rateBasePerMicro: "0",
      tokenDecimals: 18,
      poolBase: "0",
      projectCapBase: "0",
      windowMonths: 12,
      claimChain: "robinhood",
    },
    accruals: paid.map(([obligationId, paidObservedAt]) => ({
      obligationId,
      projectId: "p1",
      referrerGithubId: "123",
      referrerGithubLogin: "referrer",
      grossBase: "0",
      network: "base",
      paidTransaction: "0xabc",
      paidObservedAt,
      assetAddress: "0x0000000000000000000000000000000000000000",
      assetSymbol: "USDC",
      computedBase: "0",
      accruedBase: "0",
      outcome: "held",
      reason: "held",
    })),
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

const check = (paid: [string, unknown][]) =>
  checkReferralFiles({
    origin: "https://slop.cash",
    firstPeriod: "2026-11",
    now: new Date("2026-12-03T00:00:00.000Z"),
    fetch: filedMonth(paid),
  });

test("accepts exact UTC payouts inside the filed period, in canonical order", async () => {
  const result = await check([
    ["o1", "2026-11-01T00:00:00.000Z"],
    ["o2", "2026-11-15T12:00:00Z"],
    ["o3", "2026-11-15T12:00:00Z"],
    ["o4", "2026-11-30T23:59:59.999Z"],
  ]);
  expect(result.files).toHaveLength(1);
});

test("accepts one instant spelled two ways, obligation ids in order", async () => {
  const result = await check([
    ["o1", "2026-11-15T12:00:00Z"],
    ["o2", "2026-11-15T12:00:00.000Z"],
    ["o3", "2026-11-15T12:00:00.00Z"],
  ]);
  expect(result.files).toHaveLength(1);
});

test.each([
  ["before the period", [["o1", "2026-10-31T23:59:59.999Z"]]],
  ["at the period end", [["o1", "2026-12-01T00:00:00.000Z"]]],
  ["not an exact UTC instant", [["o1", "2026-11-15T12:00:00+01:00"]]],
  ["an impossible date", [["o1", "2026-11-31T00:00:00.000Z"]]],
  ["missing", [["o1", undefined]]],
  ["not a string", [["o1", 123]]],
  [
    "out of canonical order",
    [
      ["o1", "2026-11-16T00:00:00.000Z"],
      ["o2", "2026-11-15T00:00:00.000Z"],
    ],
  ],
  [
    "same instant, obligation ids reversed",
    [
      ["o2", "2026-11-15T00:00:00.000Z"],
      ["o1", "2026-11-15T00:00:00.000Z"],
    ],
  ],
  [
    "same instant spelled two ways, obligation ids reversed",
    [
      ["o2", "2026-11-15T12:00:00.000Z"],
      ["o1", "2026-11-15T12:00:00Z"],
    ],
  ],
] as [string, [string, unknown][]][])(
  "refuses a payout %s",
  async (_label, paid) => {
    await expect(check(paid)).rejects.toThrow(
      "referral_paid_observed_mismatch",
    );
  },
);
