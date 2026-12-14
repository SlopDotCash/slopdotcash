// spec/settlement/prizeSigner.md, "Every entry names a positive actor and amount, no team or excluded account and no used source, within the free balance"
import { describe, expect, it } from "vitest";
import { solanaEntries } from "../src/signer/prizeChecksSolana.ts";

const row = { kind: "split" as const, sequence: 1, entries: "[]", excludedActorIds: "[]", total: "1000", count: 1 };
const view = { rule: "split" as const, windowEnd: 1000n, payoutDeadline: 2000n, finalizedTime: 1500n, now: 1500n, split: undefined, picksBatches: undefined, programId: "11111111111111111111111111111111" as never, prize: "11111111111111111111111111111111" as never, networkDomain: `0x${"0".repeat(64)}` as never, free: 100000n, lastPickSource: `0x${"0".repeat(64)}` as never };
const award = (actorId: bigint, gross: bigint) => ({ actorId, gross, sourceDigest: `0x${"1".padStart(64, "0")}` as never });

describe("solana prize entries", () => {
  it("refuses a non-positive actor or gross", () => {
    expect(solanaEntries(row, view, [award(-1n, 1000n)], [])).toEqual({ kind: "refused", reason: "bad_entries" });
    expect(solanaEntries(row, view, [award(701n, -1000n)], []).kind).toBe("refused");
    expect(solanaEntries(row, view, [award(0n, 1000n)], []).kind).toBe("refused");
    expect(solanaEntries(row, view, [award(701n, 1000n)], []).kind).toBe("entries");
  });
});
