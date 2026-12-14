// spec/settlement/prizePots.md, "A pot is funded when it holds its stated amount"
import { describe, expect, it } from "vitest";
import { commitSplitChunkCalldata, splitChunkRootCall } from "../src/chain/evm/prizeState.ts";

const chunk = [{ actorId: 1n, gross: 5n, sourceDigest: `0x${"1".repeat(64)}` as const }];

describe("split chunk index", () => {
  it("calls no split chunk naming no whole index", () => {
    expect(splitChunkRootCall(1)).toContain("0001");
    expect(splitChunkRootCall(Number.NaN)).toBe("0x");
    expect(splitChunkRootCall(1.5)).toBe("0x");
    expect(splitChunkRootCall(-1)).toBe("0x");
    expect(() => commitSplitChunkCalldata(Number.POSITIVE_INFINITY, chunk)).toThrow(RangeError);
    expect(() => commitSplitChunkCalldata(-1, chunk)).toThrow(RangeError);
    expect(commitSplitChunkCalldata(0, chunk).startsWith("0x")).toBe(true);
  });
});
