// spec/contracts/solanaPrize.md, "Story: Stage an award list on chain"
import { describe, expect, it } from "vitest";
import { prizeFrontierRoot } from "../src/chain/solana/prize/tree.ts";

const leaf = `0x${"11".repeat(32)}` as const;
const frontier = [leaf, leaf, leaf, leaf, leaf, leaf, leaf, leaf, leaf];

describe("prizeFrontierRoot count", () => {
  it("refuses a fractional, negative or over-cap count instead of reading its bits", () => {
    expect(prizeFrontierRoot(frontier, 1)).toBe(leaf);
    expect(prizeFrontierRoot(frontier, 0)).toBeUndefined();
    expect(prizeFrontierRoot(frontier, 1.5)).toBeUndefined();
    expect(prizeFrontierRoot(frontier, -1)).toBeUndefined();
    expect(prizeFrontierRoot(frontier, Number.NaN)).toBeUndefined();
    expect(prizeFrontierRoot(frontier, 501)).toBeUndefined();
    expect(prizeFrontierRoot([leaf], 3)).toBeUndefined();
  });
});
