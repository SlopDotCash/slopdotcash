// spec/contracts/solanaPrize.md, "Anyone proposes its own staged list, with the split signer's attestation, as the split once the window has ended and at least 72 hours before the backstop"
import { assert, describe, it } from "@effect/vitest";
import { accountDiscriminator } from "../src/chain/solana/accounts.ts";
import { decodeSplit } from "../src/chain/solana/prize/accounts.ts";

function split(objected: boolean, voided: boolean, committed: boolean, released: boolean): Uint8Array {
  const data = new Uint8Array(117);
  data.set(accountDiscriminator("Split"), 0);
  data[84] = 1;
  data[112] = objected ? 1 : 0;
  data[113] = voided ? 1 : 0;
  data[114] = committed ? 1 : 0;
  data[115] = released ? 1 : 0;
  return data;
}

describe("solana prize split decoding", () => {
  it(`refuses a split whose flags contradict each other (spec/contracts/solanaPrize.md, "Anyone proposes its own staged list, with the split signer's attestation, as the split once the window has ended and at least 72 hours before the backstop")`, () => {
    assert.strictEqual(decodeSplit(split(true, false, true, false)), undefined);
    assert.strictEqual(decodeSplit(split(false, true, true, false)), undefined);
    assert.strictEqual(decodeSplit(split(true, true, false, false)), undefined);
    assert.strictEqual(decodeSplit(split(false, false, false, true)), undefined);
  });

  it(`keeps split flag states the program can hold (spec/contracts/solanaPrize.md, "Anyone proposes its own staged list, with the split signer's attestation, as the split once the window has ended and at least 72 hours before the backstop")`, () => {
    assert.strictEqual(decodeSplit(split(false, false, false, false))?.round, 1);
    assert.strictEqual(decodeSplit(split(true, false, false, false))?.objected, true);
    assert.strictEqual(decodeSplit(split(false, true, false, false))?.voided, true);
    assert.strictEqual(decodeSplit(split(false, false, true, false))?.committed, true);
    assert.strictEqual(decodeSplit(split(false, false, true, true))?.released, true);
  });
});
