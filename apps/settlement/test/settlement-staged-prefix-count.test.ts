// spec/settlement/prizePots.md, "Picks resume from the sponsor's staging account"
import { describe, expect, it } from "vitest";
import { prizeLeaf } from "../src/chain/solana/prize/tree.ts";
import { stagedPrefix } from "../src/prizes/solanaStepPlan.ts";

const first = { actorId: 1n, gross: 5n, sourceDigest: `0x${"0".repeat(64)}` as const };
const second = { actorId: 2n, gross: 7n, sourceDigest: `0x${"1".repeat(64)}` as const };
const frontier = [prizeLeaf(first)];

describe("staged prefix", () => {
  it("resumes only a whole staged count", () => {
    expect(stagedPrefix([first, second], { count: 1, total: 5n, frontier })).toBe(true);
    expect(stagedPrefix([first, second], { count: 1.5, total: 5n, frontier })).toBe(false);
    expect(stagedPrefix([first, second], { count: Number.NaN, total: 5n, frontier })).toBe(false);
    expect(stagedPrefix([first, second], { count: -1, total: 0n, frontier: [] })).toBe(false);
    expect(stagedPrefix([first, second], { count: 0, total: 0n, frontier: [] })).toBe(true);
  });
});
