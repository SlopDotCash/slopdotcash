// spec/settlement/signer.md, "A bind transaction retires only after its revert is finalized at the canonical block"
import { assert, describe, it } from "@effect/vitest";
import { quantity, toQuantity } from "../src/chain/evmCodec.ts";

describe("toQuantity", () => {
  it("encodes non-negative bigints into canonical JSON-RPC hex quantities that round-trip through quantity()", () => {
    for (const value of [0n, 1n, 15n, 16n, 255n, 1_000_000_000_000_000_000n]) {
      const hex = toQuantity(value);
      assert.strictEqual(quantity(hex), value);
    }
    assert.strictEqual(toQuantity(0n), "0x0");
    assert.strictEqual(toQuantity(255n), "0xff");
  });

  it("throws RangeError instead of emitting malformed 0x-... hex for negative bigints", () => {
    assert.throws(() => toQuantity(-1n), RangeError);
    assert.throws(() => toQuantity(-255n), RangeError);
  });
});
