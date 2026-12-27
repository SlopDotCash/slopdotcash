// spec/contracts/solanaPrize.md, "The registrar replaces the identity authority, the split signer or itself only after seven days, and the four keys stay distinct"
import { assert, describe, it } from "@effect/vitest";
import { accountDiscriminator } from "../src/chain/solana/accounts.ts";
import { decodeConfig } from "../src/chain/solana/prize/accounts.ts";

// Pending keys sit at 177/209/241, their effective times (i64 LE) at 273/281/289.
function config(pending: ReadonlyArray<number>, at: bigint): Uint8Array {
  const data = new Uint8Array(298);
  data.set(accountDiscriminator("Config"), 0);
  for (const offset of pending) data[offset] = 7;
  let rest = at < 0n ? at + (1n << 64n) : at;
  for (const offset of [273, 281, 289])
    for (let index = 0; index < 8; index++) {
      data[offset + index] = Number((rest >> BigInt(8 * index)) & 255n);
    }
  return data;
}

describe("solana prize config decoding", () => {
  it(`refuses a pending rotation with no positive effective time (spec/contracts/solanaPrize.md, "The registrar replaces the identity authority, the split signer or itself only after seven days, and the four keys stay distinct")`, () => {
    assert.strictEqual(decodeConfig(config([177], 0n)), undefined);
    assert.strictEqual(decodeConfig(config([209], -1n)), undefined);
    assert.strictEqual(decodeConfig(config([241], 0n)), undefined);
  });

  it(`keeps no pending rotation, and a noticed pending rotation (spec/contracts/solanaPrize.md, "The registrar replaces the identity authority, the split signer or itself only after seven days, and the four keys stay distinct")`, () => {
    assert.notStrictEqual(decodeConfig(config([], 0n)), undefined);
    assert.strictEqual(decodeConfig(config([177, 209, 241], 604800n))?.registrarAt, 604800n);
  });
});
