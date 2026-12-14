import { describe, expect, it } from "vitest";
import type { Hex } from "viem";
import { buildTree, verifyProof } from "../src/referrals/merkle.ts";

describe("verifyProof root case", () => {
  it("verifies against an uppercase root as against the lowercase one", () => {
    const leaves = [
      { address: "0x1111111111111111111111111111111111111111", cumulativeBase: 100n },
      { address: "0x2222222222222222222222222222222222222222", cumulativeBase: 200n },
    ];
    const tree = buildTree(leaves);
    if (tree === null) throw new Error("tree");
    const leaf = tree.leaves[0];
    if (leaf === undefined) throw new Error("leaf");
    expect(verifyProof(tree.root, leaf, leaf.proof)).toBe(true);
    expect(verifyProof(`0x${tree.root.slice(2).toUpperCase()}` as Hex, leaf, leaf.proof)).toBe(true);
    expect(verifyProof(`0x${"0".repeat(64)}` as Hex, leaf, leaf.proof)).toBe(false);
  });
});
