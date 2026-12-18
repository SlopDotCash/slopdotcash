// spec/settlement/referralPublication.md, "The next immutable filed tree supplies every root entry"
import { describe, expect, it } from "vitest";
import { buildTree, verifyProof } from "../src/referrals/merkle.ts";

const upper = (hash: string) => `0x${hash.slice(2).toUpperCase()}` as `0x${string}`;

describe("referral Merkle proof verification", () => {
  it("verifies against an upper-case root and proof, and refuses malformed hashes", () => {
    const tree = buildTree([
      { address: "0x0000000000000000000000000000000000000001", cumulativeBase: 5n },
      { address: "0x0000000000000000000000000000000000000002", cumulativeBase: 7n },
    ]);
    expect(tree).not.toBeNull();
    const leaf = tree?.leaves[0];
    expect(leaf).toBeDefined();
    if (tree === null || leaf === undefined) return;
    expect(verifyProof(tree.root, leaf, leaf.proof)).toBe(true);
    expect(verifyProof(upper(tree.root), leaf, leaf.proof.map(upper))).toBe(true);
    expect(verifyProof("0x1234", leaf, leaf.proof)).toBe(false);
    expect(verifyProof(tree.root, leaf, ["0xzz"])).toBe(false);
  });
});
