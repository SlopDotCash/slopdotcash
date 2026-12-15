// spec/settlement/prizeSigner.md, "Every entry names a positive actor and amount, no team or excluded account and no used source, within the free balance"
import { describe, expect, it } from "vitest";
import { solanaEntries } from "../src/signer/prizeChecksSolana.ts";
const row = { kind: "split" } as never;
const view = { lastPickSource: `0x${"00".repeat(32)}` } as never;
const award = (actorId: bigint, gross: bigint) => ({ actorId, gross, sourceDigest: `0x${"11".repeat(32)}` }) as never;
describe("solana entry positive", () => {
  it("actor zero and non-positive gross are refused", () => {
    expect(solanaEntries(row, view, [award(0n, 5n)], []).kind).toBe("refused");
    expect(solanaEntries(row, view, [award(7n, 0n)], []).kind).toBe("refused");
    expect(solanaEntries(row, view, [award(7n, -5n)], []).kind).toBe("refused");
  });
  it("a positive entry still lists", () => {
    expect(solanaEntries(row, view, [award(7n, 5n)], []).kind).toBe("entries");
  });
});
