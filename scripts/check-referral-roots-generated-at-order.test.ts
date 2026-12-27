import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { checkReferralFiles } from "./check-referral-roots";

// Two filed months. Months are filed in ordinal order (the accrual
// producer stamps generatedAt when it files each month), so December's
// file is never generated before November's. Here November is generated
// 2027-01-02; December generated a day earlier is refused, December
// generated after (or at the same instant) is accepted.
function filedMonths(decemberGeneratedAt: string) {
  const parameters = {
    rateBasePerMicro: "1",
    tokenDecimals: 18,
    poolBase: "100",
    projectCapBase: "100",
    windowMonths: 12,
    claimChain: "robinhood",
  };
  const referrers = [
    { githubId: "9", githubLogin: "user-9", cumulativeBase: "10", wallet: null },
  ];
  const november = {
    schema: "slop-referral-accrual-file-v1",
    ruleVersion: "referral-accrual-v1",
    period: "2026-11",
    epoch: 0,
    mode: "dry_run",
    generatedAt: "2027-01-02T00:00:00.000Z",
    runId: "run-1",
    parameters,
    accruals: [
      {
        obligationId: "o1",
        projectId: "p1",
        referrerGithubId: "9",
        referrerGithubLogin: "user-9",
        grossBase: "10",
        network: "robinhood-testnet",
        paidTransaction: "0xabc",
        paidObservedAt: "2026-11-15T00:00:00.000Z",
        assetAddress: "0x7e955252e15c84f5768b83c41a71f9eba181802f",
        assetSymbol: "USDG",
        computedBase: "10",
        accruedBase: "10",
        outcome: "accrued",
        reason: null,
      },
    ],
    totals: { poolAccruedBase: "10", treeTotalBase: "0" },
    referrers,
    merkle: null,
  };
  const december = {
    ...november,
    period: "2026-12",
    epoch: 1,
    generatedAt: decemberGeneratedAt,
    runId: "run-2",
    accruals: [],
  };
  const texts = [november, december].map((file) => JSON.stringify(file));
  const digests = texts.map((text) =>
    createHash("sha256").update(text).digest("hex"),
  );
  const index = {
    schema: "slop-referral-accrual-index-v1",
    files: [november, december].map((file, epoch) => ({
      period: file.period,
      epoch,
      mode: "dry_run",
      bodySha256: digests[epoch],
      merkleRoot: null,
      treeTotalBase: "0",
      leafCount: 0,
      createdAt: file.generatedAt,
      url: `/api/v1/referrals/accruals/${file.period}`,
    })),
  };
  let call = 0;
  return async () => {
    call += 1;
    if (call === 1) return new Response(JSON.stringify(index));
    return new Response(texts[call - 2], {
      headers: { "x-slop-sha256": digests[call - 2] },
    });
  };
}

const check = (decemberGeneratedAt: string) =>
  checkReferralFiles({
    origin: "https://slop.cash",
    firstPeriod: "2026-11",
    now: new Date("2027-01-04T00:00:00.000Z"),
    fetch: filedMonths(decemberGeneratedAt),
  });

test("a later month generated after the earlier month is accepted", async () => {
  const result = await check("2027-01-03T00:00:00.000Z");
  expect(result.files.length).toBe(2);
});

test("a later month generated at the same instant is accepted", async () => {
  const result = await check("2027-01-02T00:00:00.000Z");
  expect(result.files.length).toBe(2);
});

test("a later month generated before the earlier month is refused", async () => {
  await expect(check("2027-01-01T00:00:00.000Z")).rejects.toThrow(
    "referral_generated_at_order",
  );
});
