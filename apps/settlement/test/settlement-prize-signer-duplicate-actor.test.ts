// spec/settlement/prizeSigner.md, "Every entry names a positive actor and amount, no team or excluded account and no used source, within the free balance"; spec/settlement/prizePots.md, "A picks batch is refused with one fixed code"
import { assert, describe, it } from "@effect/vitest";
import type { EvmAddress } from "../src/chain/evm/abi.ts";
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

const entry = (actorId: string, source: string) => ({
  actorId,
  gross: "1000",
  sourceDigest: `0x${source.padStart(64, "0")}`,
  reason: "merged the work this prize rewards",
});

const rowWith = (entries: ReadonlyArray<ReturnType<typeof entry>>): PrizeListRow => ({
  kind: "picks",
  sequence: 1,
  entries: JSON.stringify(entries),
  excludedActorIds: "[]",
  total: String(entries.length * 1000),
  count: entries.length,
});

describe("prize signer duplicate actor", () => {
  it("refuses one account picked twice under two source digests", () => {
    assert.deepStrictEqual(prizePrecheck(rowWith([entry("701", "1"), entry("701", "2")]), view), { kind: "refused", reason: "bad_entries" });
  });

  it("still accepts distinct actors", () => {
    assert.strictEqual(prizePrecheck(rowWith([entry("701", "1"), entry("702", "2")]), view).kind, "entries");
    assert.strictEqual(prizePrecheck(rowWith([entry("701", "1")]), view).kind, "entries");
  });
});
