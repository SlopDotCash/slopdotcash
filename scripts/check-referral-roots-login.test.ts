import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { checkReferralFiles } from "./check-referral-roots";

// One filed month, one counted accrual, one wallet leaf. The producer
// freezes a month only when every accrual row names its referrer login
// (apps/settlement/src/referrals/source.vibe freezeMonth) and copies that
// login onto the referrer total (accrual.vibe referrersOf), so an empty,
// missing, or mismatched login is not a filed snapshot.
const HASH = "0x" + "11".repeat(32);

function filedMonth(accrualLogin: unknown, referrerLogin: unknown) {
  const accrual: Record<string, unknown> = {
    obligationId: "o1",
    projectId: "p1",
    referrerGithubId: "123",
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
  };
  if (accrualLogin !== undefined)
    accrual.referrerGithubLogin = accrualLogin;
  const referrer: Record<string, unknown> = {
    githubId: "123",
    cumulativeBase: "10",
    wallet: "0x" + "a1".repeat(20),
    leaf: { hash: HASH, proof: [] },
  };
  if (referrerLogin !== undefined) referrer.githubLogin = referrerLogin;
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
    accruals: [accrual],
    totals: { poolAccruedBase: "10", treeTotalBase: "10" },
    referrers: [referrer],
    merkle: {
      leaf: "keccak256(bytes.concat(keccak256(abi.encode(address,uint256 cumulativeBase))))",
      pairs: "sorted",
      root: HASH,
      leafCount: 1,
    },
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
        merkleRoot: HASH,
        treeTotalBase: "10",
        leafCount: 1,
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

const check = (accrualLogin: unknown, referrerLogin: unknown) =>
  checkReferralFiles({
    origin: "https://slop.cash",
    firstPeriod: "2026-11",
    now: new Date("2026-12-03T00:00:00.000Z"),
    fetch: filedMonth(accrualLogin, referrerLogin),
  });

test("a filed month naming its referrer login is accepted", async () => {
  const result = await check("referrer", "referrer");
  expect(result.files.length).toBe(1);
});

test("an empty or missing accrual login is refused", async () => {
  await expect(check("", "referrer")).rejects.toThrow(
    "referral_login_mismatch",
  );
  await expect(check(undefined, "referrer")).rejects.toThrow(
    "referral_login_mismatch",
  );
});

test("an empty, missing, or mismatched referrer login is refused", async () => {
  await expect(check("referrer", "")).rejects.toThrow(
    "referral_login_mismatch",
  );
  await expect(check("referrer", undefined)).rejects.toThrow(
    "referral_login_mismatch",
  );
  await expect(check("referrer", "someone-else")).rejects.toThrow(
    "referral_login_mismatch",
  );
});
