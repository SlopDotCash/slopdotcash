// spec/settlement/prizePots.md, "Picks resume from the sponsor's staging account"
import { describe, expect, it } from "vitest";
import { prizeRoot, type PrizeEntry } from "../src/chain/solana/prize/tree.ts";
import { stagedPrefix } from "../src/prizes/solanaStepPlan.ts";

const entries: PrizeEntry[] = [
  { actorId: 1n, gross: 10n, sourceDigest: `0x${"11".repeat(32)}` },
  { actorId: 2n, gross: 20n, sourceDigest: `0x${"22".repeat(32)}` },
];
const frontier = [prizeRoot(entries.slice(0, 1))];

describe("staged prefix count", () => {
  it("a fractional staged count is not a prefix", () => {
    expect(stagedPrefix(entries, { count: 1.5, total: 10n, frontier })).toBe(false);
    expect(stagedPrefix(entries, { count: -1, total: 10n, frontier })).toBe(false);
  });
  it("a whole staged count still matches", () => {
    expect(stagedPrefix(entries, { count: 1, total: 10n, frontier })).toBe(true);
    expect(stagedPrefix(entries, { count: 0, total: 0n, frontier: [] })).toBe(true);
  });
});
