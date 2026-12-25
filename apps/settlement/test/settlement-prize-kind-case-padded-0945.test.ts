import { describe, expect, it } from "vitest";
import { type PrizeListRow, type PrizeVaultView, prizePrecheck } from "../src/signer/prizeChecks.ts";

const view = {
  chainId: 8453n,
  vault: "0x00000000000000000000000000000000000000ce",
  rule: "PICKS",
  windowEnd: 1_000n,
  payoutDeadline: 2_000n,
  finalizedTime: 1_500n,
  now: 1_500n,
  split: undefined,
  picksBatches: 0,
  freeBalance: 1_000_000n,
} as unknown as PrizeVaultView;

const row = (kind: string): PrizeListRow => ({
  kind: kind as PrizeListRow["kind"],
  sequence: 1,
  entries: JSON.stringify([{ actorId: "701", gross: "1000", sourceDigest: `0x${"1".padStart(64, "0")}`, reason: "a".repeat(30) }]),
  excludedActorIds: "[]",
  total: "1000",
  count: 1,
});

describe("a prize list kind recorded padded or in capitals", () => {
  it("still matches its rule", () => {
    expect(prizePrecheck(row(" Picks "), view).kind).toBe("entries");
    expect(prizePrecheck(row("split"), view)).toEqual({ kind: "refused", reason: "wrong_kind" });
  });
});
