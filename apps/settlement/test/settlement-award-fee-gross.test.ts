// spec/settlement/escrow.md, "Events apply once, in canonical block and event order"
import { assert, describe, it } from "@effect/vitest";
import { decodeAward } from "../src/chain/evm/abi.ts";

const word = (value: bigint) => value.toString(16).padStart(64, "0");
const answer = (gross: bigint, fee: bigint) =>
  `0x${word(7n)}${word(gross)}${word(fee)}${"ab".repeat(32)}${word(1_700_000_000n)}${word(0n)}`;

describe("award state decoding", () => {
  it('refuses an award whose fee exceeds its gross (spec/settlement/escrow.md, "Events apply once, in canonical block and event order")', () => {
    assert.strictEqual(decodeAward(answer(100n, 101n)), undefined);
    assert.strictEqual(decodeAward(answer(0n, 1n)), undefined);
  });

  it('keeps an award whose fee fits inside its gross (spec/settlement/escrow.md, "Events apply once, in canonical block and event order")', () => {
    assert.strictEqual(decodeAward(answer(100n, 2n))?.fee, 2n);
    assert.strictEqual(decodeAward(answer(100n, 100n))?.gross, 100n);
    assert.strictEqual(decodeAward(answer(0n, 0n))?.gross, 0n);
  });
});
