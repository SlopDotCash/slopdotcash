// spec/settlement/prizeSigner.md, "Every entry names a positive actor and amount, no team or excluded account and no used source, within the free balance"
import { assert, describe, it } from "@effect/vitest";
import type { PrizeAward } from "../src/chain/evm/prizeTypedData.ts";
import type { PrizeListRow } from "../src/signer/prizeChecks.ts";
import { type SolanaPrizeView, solanaEntries } from "../src/signer/prizeChecksSolana.ts";

const source = `0x${"a".repeat(64)}` as PrizeAward["sourceDigest"];
const zeroSource = `0x${"0".repeat(64)}` as PrizeAward["sourceDigest"];

const row: PrizeListRow = { kind: "split", sequence: 1, entries: "[]", excludedActorIds: "[]", total: "100", count: 1 };
const view = {
  rule: "split",
  windowEnd: 0n,
  payoutDeadline: 0n,
  finalizedTime: 0n,
  now: 0n,
  split: undefined,
  picksBatches: undefined,
  programId: "11111111111111111111111111111111",
  prize: "11111111111111111111111111111111",
  networkDomain: zeroSource,
  free: 1000n,
  lastPickSource: zeroSource,
} as unknown as SolanaPrizeView;

const award = (patch: Partial<PrizeAward>): PrizeAward => ({ actorId: 7n, gross: 100n, sourceDigest: source, ...patch });

describe("solana prize entries positive actor and amount", () => {
  it('refuses a zero actor, a zero amount, and a zero source (spec/settlement/prizeSigner.md, "Every entry names a positive actor and amount, no team or excluded account and no used source, within the free balance")', () => {
    assert.deepStrictEqual(solanaEntries(row, view, [award({ actorId: 0n })], []), { kind: "refused", reason: "bad_entries" });
    assert.deepStrictEqual(solanaEntries(row, view, [award({ gross: 0n })], []), { kind: "refused", reason: "bad_entries" });
    assert.deepStrictEqual(solanaEntries(row, view, [award({ sourceDigest: zeroSource })], []), { kind: "refused", reason: "bad_entries" });
  });

  it('keeps a positive actor and amount with a real source (spec/settlement/prizeSigner.md, "Every entry names a positive actor and amount, no team or excluded account and no used source, within the free balance")', () => {
    assert.deepStrictEqual(solanaEntries(row, view, [award({})], []), { kind: "entries", entries: [{ actorId: 7n, gross: 100n, sourceDigest: source }] });
  });
});
