// spec/contracts/solanaPrize.md, "Anyone commits the proposed split once its 72-hour review has passed without an objection or a void, which reserves its whole total at once"
import { assert, describe, it } from "@effect/vitest";
import { accountDiscriminator } from "../src/chain/solana/accounts.ts";
import { decodeSplit } from "../src/chain/solana/prize/accounts.ts";

function split(proposedAt: bigint, committedAt: bigint, committed: boolean): Uint8Array {
  const data = new Uint8Array(117);
  const view = new DataView(data.buffer);
  data.set(accountDiscriminator("Split"), 0);
  data[8] = 1;
  data[40] = 2;
  view.setBigUint64(72, 100n, true);
  view.setUint32(80, 1, true);
  view.setUint32(84, 1, true);
  view.setBigInt64(88, proposedAt, true);
  view.setBigInt64(96, committedAt, true);
  data[114] = committed ? 1 : 0;
  return data;
}

describe("solana prize split decoding", () => {
  it(`refuses a split committed before its 72-hour review passed (spec/contracts/solanaPrize.md, "Anyone commits the proposed split once its 72-hour review has passed without an objection or a void, which reserves its whole total at once")`, () => {
    assert.strictEqual(decodeSplit(split(0n, 0n, false)), undefined);
    assert.strictEqual(decodeSplit(split(-1n, 0n, false)), undefined);
    assert.strictEqual(decodeSplit(split(1000n, 1000n, true)), undefined);
    assert.strictEqual(decodeSplit(split(1000n, 1000n + 259199n, true)), undefined);
    assert.strictEqual(decodeSplit(split(1000n, 1000n + 259200n, false)), undefined);
  });

  it(`keeps a split the program can hold (spec/contracts/solanaPrize.md, "Anyone commits the proposed split once its 72-hour review has passed without an objection or a void, which reserves its whole total at once")`, () => {
    assert.notStrictEqual(decodeSplit(split(1000n, 0n, false)), undefined);
    assert.notStrictEqual(decodeSplit(split(1000n, 1000n + 259200n, true)), undefined);
  });
});
