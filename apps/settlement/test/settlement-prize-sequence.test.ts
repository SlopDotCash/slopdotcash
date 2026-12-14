// spec/settlement/prizeSigner.md, "A list is signed only after the window ends, for the next round or batch, while the contract can still take it"
import { describe, expect, it } from "vitest";
import { prizePrecheck } from "../src/signer/prizeChecks.ts";

const view = { rule: "picks" as const, windowEnd: 1000n, payoutDeadline: 2000n, finalizedTime: 1500n, now: 1500n, split: undefined, picksBatches: 0 };
const row = (sequence: number) => ({ kind: "picks" as const, sequence, entries: JSON.stringify([{ actorId: "701", gross: "1000", sourceDigest: `0x${"1".padStart(64, "0")}`, reason: "a sufficiently long reason text" }]), excludedActorIds: "[]", total: "1000", count: 1 });

describe("prize list sequence", () => {
  it("refuses a non-finite or fractional batch sequence", () => {
    expect(prizePrecheck(row(Number.NaN), view)).toEqual({ kind: "refused", reason: "wrong_batch" });
    expect(prizePrecheck(row(Number.POSITIVE_INFINITY), view).kind).toBe("refused");
    expect(prizePrecheck(row(1.5), view).kind).toBe("refused");
    expect(prizePrecheck(row(1), view).kind).toBe("entries");
  });
});
