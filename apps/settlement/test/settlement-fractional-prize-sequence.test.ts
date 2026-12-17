import { describe, expect, it } from "vitest";
import { prizePrecheck } from "../src/signer/prizeChecks.ts";
const view = { rule: "split", windowEnd: 100n, payoutDeadline: 1000n, finalizedTime: 100n, now: 100n, split: { round: 0, proposedAt: 0n, chunks: 0, objected: false, committed: false, committedChunks: 0, voided: false }, picksBatches: undefined } as never;
const entries = JSON.stringify([{ actorId: 1, gross: 1, sourceDigest: `0x${"11".repeat(32)}` }]);
describe("fractional prize sequence", () => {
  it("a sequence that is not a whole round is refused", () => {
    const row = { kind: "split", sequence: 1.5, entries, excludedActorIds: "[]", total: "1", count: 1 } as never;
    expect(prizePrecheck(row, view)).toEqual({ kind: "refused", reason: "wrong_round" });
    expect(prizePrecheck({ ...(row as object), sequence: 1 } as never, view).kind).toBe("entries");
  });
});
