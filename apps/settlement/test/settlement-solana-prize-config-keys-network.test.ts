// spec/contracts/solanaPrize.md, "The program's upgrade authority writes the Config once, with four distinct keys, a non-zero network and a binding delay of at most 14 days"
import { assert, describe, it } from "@effect/vitest";
import { accountDiscriminator } from "../src/chain/solana/accounts.ts";
import { decodeConfig } from "../src/chain/solana/prize/accounts.ts";

function config(keys: ReadonlyArray<number>, networkByte: number): Uint8Array {
  const data = new Uint8Array(298);
  data.set(accountDiscriminator("Config"), 0);
  keys.forEach((byte, at) => {
    data[8 + at * 32] = byte;
  });
  data[136] = networkByte;
  return data;
}

describe("solana prize config decoding", () => {
  it(`refuses a config with a zero or repeated key, or a zero network (spec/contracts/solanaPrize.md, "The program's upgrade authority writes the Config once, with four distinct keys, a non-zero network and a binding delay of at most 14 days")`, () => {
    assert.strictEqual(decodeConfig(config([0, 2, 3, 4], 1)), undefined);
    assert.strictEqual(decodeConfig(config([1, 0, 3, 4], 1)), undefined);
    assert.strictEqual(decodeConfig(config([1, 2, 0, 4], 1)), undefined);
    assert.strictEqual(decodeConfig(config([1, 2, 3, 0], 1)), undefined);
    assert.strictEqual(decodeConfig(config([1, 1, 3, 4], 1)), undefined);
    assert.strictEqual(decodeConfig(config([1, 2, 3, 1], 1)), undefined);
    assert.strictEqual(decodeConfig(config([1, 2, 3, 4], 0)), undefined);
  });

  it(`keeps a config the program can hold (spec/contracts/solanaPrize.md, "The program's upgrade authority writes the Config once, with four distinct keys, a non-zero network and a binding delay of at most 14 days")`, () => {
    assert.notStrictEqual(decodeConfig(config([1, 2, 3, 4], 1)), undefined);
  });
});
