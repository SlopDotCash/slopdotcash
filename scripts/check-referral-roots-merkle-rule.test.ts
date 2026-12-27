import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { checkReferralFiles } from "./check-referral-roots";

// One filed month with a single counted accrual and one wallet leaf, so the
// merkle metadata is the only thing that can refuse it. The producer stamps
// the leaf rule and sorted pairs it built the tree with
// (apps/settlement/src/referrals/fileBytes.ts: LEAF_RULE and pairs "sorted"),
// and a claimant verifies a proof from those fields, so a file naming a
// different rule is not the tree this watcher recomputed.
const root =
  "0x0eee30bdfa8ed8f8adda1cf106e81a54fcfc67e8df865debed6cb27fef6aab69";
const leafRule =
  "keccak256(bytes.concat(keccak256(abi.encode(address,uint256 cumulativeBase))))";

function filedMonth(merkle: Record<string, unknown>) {
  const generatedAt = "2026-12-02T00:00:00.000Z";
  const file = {
    schema: "slop-referral-accrual-file-v1",
    ruleVersion: "referral-accrual-v1",
    period: "2026-11",
    epoch: 0,
    mode: "dry_run",
    generatedAt,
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
        grossBase: "10",
        network: "robinhood-testnet",
        assetAddress: "0x7e955252e15c84f5768b83c41a71f9eba181802f",
        assetSymbol: "USDG",
        computedBase: "10",
        accruedBase: "10",
        outcome: "accrued",
      },
    ],
    totals: { poolAccruedBase: "10", treeTotalBase: "10" },
    referrers: [
      {
        githubId: "123",
        cumulativeBase: "10",
        wallet: `0x${"a1".repeat(20)}`,
        leaf: { hash: root, proof: [] },
      },
    ],
    merkle,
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
        merkleRoot: root,
        treeTotalBase: "10",
        leafCount: 1,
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

const check = (merkle: Record<string, unknown>) =>
  checkReferralFiles({
    origin: "https://slop.cash",
    firstPeriod: "2026-11",
    now: new Date("2026-12-03T00:00:00.000Z"),
    fetch: filedMonth(merkle),
  });

test("the producer leaf rule and sorted pairs are accepted", async () => {
  const result = await check({
    leaf: leafRule,
    pairs: "sorted",
    root,
    leafCount: 1,
  });
  expect(result.files).toHaveLength(1);
});

test.each([
  { leaf: "keccak256(address)", pairs: "sorted", root, leafCount: 1 },
  { leaf: leafRule, pairs: "positional", root, leafCount: 1 },
  { root, leafCount: 1 },
])("a merkle rule the producer never stamps %p is refused", async (merkle) => {
  await expect(check(merkle)).rejects.toThrow("referral_tree_mismatch");
});
