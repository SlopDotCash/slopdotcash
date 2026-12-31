import { assert, describe, it } from "@effect/vitest";
import { partPrint, partsOf, partsWithin } from "../src/monthlyCommitment/closedParts.ts";

describe("partsWithin", () => {
  it('counts multiplicity, so an open part repeated as its closed alias exceeds the legacy month (spec/settlement/monthlyCommitment.md, "A retained V1 authorization of the same frozen month may win on EVM")', () => {
    const sourceA = `0x${"11".repeat(32)}`;
    const sourceB = `0x${"22".repeat(32)}`;
    const openA = { githubUserId: "11", grossMicro: "100", sourceDigest: sourceA };
    const openB = { githubUserId: "12", grossMicro: "100", sourceDigest: sourceB };
    const closedA = { closed: String(partPrint("evm", openA.githubUserId, openA.grossMicro, sourceA)), grossMicro: "100" };
    const kept = partsOf("evm", [openA, openB]);
    assert.deepStrictEqual(
      {
        aliasRepeat: partsWithin(partsOf("evm", [openA, closedA]), kept),
        exact: partsWithin(partsOf("evm", [openB, openA]), kept),
        subset: partsWithin(partsOf("evm", [closedA]), kept),
      },
      { aliasRepeat: false, exact: true, subset: true },
    );
  });
});
