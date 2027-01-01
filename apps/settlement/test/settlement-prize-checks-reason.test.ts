// spec/settlement/prizeSigner.md, "A list is signed only after the window ends, for the next round or batch, while the contract can still take it"; spec/settlement/prizePots.md, "Story: Sponsor picks name their source"
import { assert, describe, it } from "@effect/vitest";
import type { EvmAddress } from "../src/chain/evm/abi.ts";
import { pickReasonOk } from "../src/prizes/record.ts";
import { type PrizeListRow, type PrizeVaultView, prizePrecheck } from "../src/signer/prizeChecks.ts";

const view: PrizeVaultView = {
  chainId: 8453n,
  vault: "0x00000000000000000000000000000000000000ce" as EvmAddress,
  rule: "picks",
  windowEnd: 1_000n,
  payoutDeadline: 2_000n,
  finalizedTime: 1_500n,
  now: 1_500n,
  split: undefined,
  picksBatches: 0,
  freeBalance: 1_000_000n,
};

const rowWithReason = (reason: string): PrizeListRow => ({
  kind: "picks",
  sequence: 1,
  entries: JSON.stringify([{ actorId: "701", gross: "1000", sourceDigest: `0x${"1".padStart(64, "0")}`, reason }]),
  excludedActorIds: "[]",
  total: "1000",
  count: 1,
});

describe("prize signer pick reason length", () => {
  it("counts reason characters, not UTF-16 code units", () => {
    assert.strictEqual(prizePrecheck(rowWithReason("🏆".repeat(20)), view).kind, "entries");
    assert.strictEqual(prizePrecheck(rowWithReason("🏆".repeat(300)), view).kind, "entries");
    assert.strictEqual(prizePrecheck(rowWithReason("🏆".repeat(500)), view).kind, "entries");
  });

  it("still refuses a reason outside 20 to 500 characters", () => {
    assert.deepStrictEqual(prizePrecheck(rowWithReason("🏆".repeat(19)), view), { kind: "refused", reason: "reason_missing" });
    assert.deepStrictEqual(prizePrecheck(rowWithReason("🏆".repeat(501)), view), { kind: "refused", reason: "reason_missing" });
    assert.deepStrictEqual(prizePrecheck(rowWithReason("too short"), view), { kind: "refused", reason: "reason_missing" });
  });

  it("measures the trimmed reason at both bounds", () => {
    assert.strictEqual(prizePrecheck(rowWithReason(`  ${"a".repeat(500)}  `), view).kind, "entries");
    assert.deepStrictEqual(prizePrecheck(rowWithReason(`  ${"a".repeat(19)}  `), view), { kind: "refused", reason: "reason_missing" });
  });

  it("refuses a reason carrying invisible or direction characters at submission and at signing", () => {
    for (const reason of [
      "Merged the \u202etxt.exe fix that unblocked the release",
      "Merged the fix\u200b that unblocked the whole release",
      "Merged the fix that unblocked the release\u{e0041} train",
      "\ufeffMerged the fix that unblocked the whole release",
      "Merged the fix\nthat unblocked the whole release train",
    ]) {
      assert.strictEqual(pickReasonOk(reason), false);
      assert.deepStrictEqual(prizePrecheck(rowWithReason(reason), view), { kind: "refused", reason: "reason_missing" });
    }
    const joined = "Merged the family \u{1f468}\u200d\u{1f469}\u200d\u{1f467} fix that unblocked the release";
    assert.strictEqual(pickReasonOk(joined), true);
    assert.strictEqual(prizePrecheck(rowWithReason(joined), view).kind, "entries");
  });

  it("gives the same answer at submission and at signing", () => {
    for (const [count, accepted] of [[19, false], [20, true], [500, true], [501, false]] as const) {
      const reason = "🏆".repeat(count);
      assert.strictEqual(pickReasonOk(reason), accepted);
      assert.strictEqual(prizePrecheck(rowWithReason(reason), view).kind === "entries", accepted);
    }
  });
});
