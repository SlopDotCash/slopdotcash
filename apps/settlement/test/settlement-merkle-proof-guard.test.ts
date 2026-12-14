// spec/settlement/referralPublication.md, "The next immutable filed tree supplies every root entry"
import { describe, expect, it } from "vitest";
import { buildTree, verifyProof } from "../src/referrals/merkle.ts";

describe("verifyProof", () => {
  it("accepts a filed leaf proof", () => {
    const tree = buildTree([
      { address: `0x${"11".repeat(20)}`, cumulativeBase: 100n },
      { address: `0x${"22".repeat(20)}`, cumulativeBase: 50n },
    ]);
    const leaf = tree?.leaves[0];
    expect(tree).not.toBeNull();
    expect(leaf).toBeDefined();
    if (tree !== null && leaf !== undefined) expect(verifyProof(tree.root, leaf, leaf.proof)).toBe(true);
  });

  it("rejects malformed roots, siblings and leaves instead of throwing", () => {
    const tree = buildTree([
      { address: `0x${"11".repeat(20)}`, cumulativeBase: 100n },
      { address: `0x${"22".repeat(20)}`, cumulativeBase: 50n },
    ]);
    const leaf = tree?.leaves[0];
    if (tree === null || leaf === undefined) throw new Error("tree fixture missing");
    const upper = leaf.proof.map((sibling) => sibling.toUpperCase().replace("0X", "0x") as typeof sibling);
    expect(verifyProof(tree.root, leaf, upper)).toBe(false);
    expect(verifyProof(tree.root, leaf, ["0x12"] as never)).toBe(false);
    expect(verifyProof("0xzz", leaf, leaf.proof)).toBe(false);
    expect(verifyProof(tree.root, { address: "bad", cumulativeBase: 100n }, [])).toBe(false);
    expect(verifyProof(tree.root, { address: leaf.address, cumulativeBase: -1n }, [])).toBe(false);
  });
});
