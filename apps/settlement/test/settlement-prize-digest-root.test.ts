// spec/settlement/prizePots.md, "Story: Create a prize pot"
import { assert, describe, it } from "@effect/vitest";
import type { EvmAddress, Hex } from "../src/chain/evm/abi.ts";
import { prizeBindingTypedData, prizePicksDigest, prizeSplitDigest } from "../src/chain/evm/prizeTypedData.ts";

const vault = "0x1111111111111111111111111111111111111111" as EvmAddress;
const root = `0x${"ab".repeat(32)}` as Hex;
const badRoots = [`0x${"0".repeat(64)}`, "0x1234", `0x${"a".repeat(63)}`, `0x${"a".repeat(65)}`, `0x${"g".repeat(64)}`, "ab".repeat(32)] as Hex[];

describe("prize typed-data digests", () => {
  it('refuses a split or picks root that is not a nonzero bytes32 (spec/settlement/prizePots.md, "Story: Create a prize pot")', () => {
    for (const bad of badRoots) {
      assert.throws(() => prizeSplitDigest(8453n, vault, { root: bad, total: 100n, count: 1, round: 1 }), RangeError, bad);
      assert.throws(() => prizePicksDigest(8453n, vault, { root: bad, total: 100n, count: 1, batch: 1 }), RangeError, bad);
    }
  });

  it('refuses a binding claim digest that is not a nonzero bytes32 (spec/settlement/prizePots.md, "Story: Create a prize pot")', () => {
    for (const claimDigest of badRoots)
      assert.throws(
        () => prizeBindingTypedData(8453n, vault, { actorId: 1n, destination: vault, expectedVersion: 1n, claimDigest, expiresAt: 1n }),
        RangeError,
        claimDigest,
      );
  });

  it('keeps a real nonzero bytes32 root and claim digest accepted (spec/settlement/prizePots.md, "Story: Create a prize pot")', () => {
    assert.match(prizeSplitDigest(8453n, vault, { root, total: 100n, count: 1, round: 1 }), /^0x[0-9a-f]{64}$/u);
    assert.match(prizePicksDigest(8453n, vault, { root, total: 100n, count: 1, batch: 1 }), /^0x[0-9a-f]{64}$/u);
    assert.strictEqual(
      prizeBindingTypedData(8453n, vault, { actorId: 1n, destination: vault, expectedVersion: 1n, claimDigest: root, expiresAt: 1n }).message.claimDigest,
      root,
    );
  });
});
