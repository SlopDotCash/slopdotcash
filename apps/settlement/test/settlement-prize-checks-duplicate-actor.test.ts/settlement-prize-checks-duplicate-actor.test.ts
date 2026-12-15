// spec/settlement/prizeSigner.md, "Every entry names a positive actor and amount, no team or excluded account and no used source, within the free balance"; spec/settlement/prizePots.md, "At most the 500 highest weights share the free balance"
import { assert, describe, it } from "@effect/vitest";
import type { Address } from "@repo/platform/chain/solanaWire";
import type { Bytes32, EvmAddress, Hex } from "../src/chain/evm/abi.ts";
import type { PrizeAward } from "../src/chain/evm/prizeTypedData.ts";
import { type PrizeListRow, type PrizeVaultView, prizeDecision } from "../src/signer/prizeChecks.ts";
import { type SolanaPrizeView, solanaEntries } from "../src/signer/prizeChecksSolana.ts";

const source = (last: string): Hex => `0x${last.padStart(64, "0")}` as Hex;
const award = (actorId: bigint, last: string): PrizeAward => ({ actorId, gross: 1000n, sourceDigest: source(last) });

const row: PrizeListRow = { kind: "split", sequence: 1, entries: "[]", excludedActorIds: "[]", total: "2000", count: 2 };

const evmView: PrizeVaultView = {
  chainId: 8453n,
  vault: "0x00000000000000000000000000000000000000ce" as EvmAddress,
  rule: "split",
  windowEnd: 1_000n,
  payoutDeadline: 2_000n,
  finalizedTime: 1_500n,
  now: 1_500n,
  split: undefined,
  picksBatches: undefined,
  freeBalance: 1_000_000n,
};

const solanaView: SolanaPrizeView = {
  rule: "split",
  windowEnd: 1_000n,
  payoutDeadline: 2_000n,
  finalizedTime: 1_500n,
  now: 1_500n,
  split: undefined,
  picksBatches: undefined,
  programId: "11111111111111111111111111111111" as Address,
  prize: "11111111111111111111111111111111" as Address,
  networkDomain: source("ff") as Bytes32,
  free: 1_000_000n,
  lastPickSource: source("0") as Bytes32,
};

describe("prize signer duplicate actor", () => {
  it("refuses an EVM list naming one account twice under two sources", () => {
    assert.deepStrictEqual(prizeDecision(row, evmView, [award(701n, "1"), award(701n, "2")], [], new Set()), { kind: "refused", reason: "bad_entries" });
    assert.strictEqual(prizeDecision(row, evmView, [award(701n, "1"), award(702n, "2")], [], new Set()).kind, "sign");
  });

  it("refuses a Solana list naming one account twice under two sources", () => {
    assert.deepStrictEqual(solanaEntries(row, solanaView, [award(701n, "1"), award(701n, "2")], []), { kind: "refused", reason: "bad_entries" });
    assert.strictEqual(solanaEntries(row, solanaView, [award(701n, "1"), award(702n, "2")], []).kind, "entries");
  });
});
