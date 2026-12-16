// spec/contracts/solanaPrize.md, "Each stager writes its own list, and every staged entry has a positive actor and gross and a source above the one before"
import { describe, expect, it } from "vitest";
import type { Bytes32 } from "../src/chain/evm/abi.ts";
import { prizeFrontierRoot } from "../src/chain/solana/prize/tree.ts";

const leaf = `0x${"11".repeat(32)}` as Bytes32;
const pair = `0x${"22".repeat(32)}` as Bytes32;

describe("prize frontier root", () => {
  it("reads the root of a frontier that covers the staged count", () => {
    expect(prizeFrontierRoot([leaf], 1)).toBe(leaf);
    expect(prizeFrontierRoot([leaf, pair], 2)).toBe(pair);
  });

  it("has no root for a count that is not a staged list size", () => {
    for (const count of [0, -3, 2.5, Number.NaN, 501]) expect(prizeFrontierRoot([leaf, pair], count)).toBeUndefined();
  });

  it("has no root when the frontier stops below the highest staged level", () => {
    expect(prizeFrontierRoot([leaf, pair], 6)).toBeUndefined();
    expect(prizeFrontierRoot([], 1)).toBeUndefined();
  });
});
