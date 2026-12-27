// spec/contracts/solanaPrize.md, "Each stager writes its own list, and every staged entry has a positive actor and gross and a source above the one before"
import { assert, describe, it } from "@effect/vitest";
import { accountDiscriminator } from "../src/chain/solana/accounts.ts";
import { decodeStaging } from "../src/chain/solana/prize/accounts.ts";

function staging(stager: number, count: number, total: bigint, first: number, last: number): Uint8Array {
  const data = new Uint8Array(437);
  data.set(accountDiscriminator("Staging"), 0);
  data[8] = 1;
  data[40] = stager;
  new DataView(data.buffer).setUint32(72, count, true);
  new DataView(data.buffer).setBigUint64(76, total, true);
  data[84] = first;
  data[116] = last;
  return data;
}

describe("solana prize staging decoding", () => {
  it(`refuses a staging list the program cannot hold (spec/contracts/solanaPrize.md, "Each stager writes its own list, and every staged entry has a positive actor and gross and a source above the one before")`, () => {
    assert.strictEqual(decodeStaging(staging(0, 0, 0n, 0, 0)), undefined);
    assert.strictEqual(decodeStaging(staging(2, 0, 1n, 0, 0)), undefined);
    assert.strictEqual(decodeStaging(staging(2, 0, 0n, 3, 3)), undefined);
    assert.strictEqual(decodeStaging(staging(2, 2, 1n, 3, 4)), undefined);
    assert.strictEqual(decodeStaging(staging(2, 1, 1n, 0, 0)), undefined);
    assert.strictEqual(decodeStaging(staging(2, 2, 2n, 4, 3)), undefined);
    assert.strictEqual(decodeStaging(staging(2, 2, 2n, 3, 3)), undefined);
  });

  it(`keeps staging lists the program can hold (spec/contracts/solanaPrize.md, "Each stager writes its own list, and every staged entry has a positive actor and gross and a source above the one before")`, () => {
    assert.notStrictEqual(decodeStaging(staging(2, 0, 0n, 0, 0)), undefined);
    assert.notStrictEqual(decodeStaging(staging(2, 1, 1n, 3, 3)), undefined);
    assert.notStrictEqual(decodeStaging(staging(2, 2, 2n, 3, 4)), undefined);
  });
});
