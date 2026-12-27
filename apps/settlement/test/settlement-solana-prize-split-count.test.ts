// spec/contracts/solanaPrize.md, "Anyone proposes its own staged list, with the split signer's attestation, as the split once the window has ended and at least 72 hours before the backstop"
import { assert, describe, it } from "@effect/vitest";
import { accountDiscriminator } from "../src/chain/solana/accounts.ts";
import { decodeSplit } from "../src/chain/solana/prize/accounts.ts";

function split(count: number, round: number): Uint8Array {
  const data = new Uint8Array(117);
  data.set(accountDiscriminator("Split"), 0);
  const view = new DataView(data.buffer);
  view.setUint32(80, count, true);
  view.setUint32(84, round, true);
  return data;
}

describe("solana prize split decoding", () => {
  it(`refuses a proposed split whose entry count is outside one to five hundred (spec/contracts/solanaPrize.md, "Anyone proposes its own staged list, with the split signer's attestation, as the split once the window has ended and at least 72 hours before the backstop")`, () => {
    assert.strictEqual(decodeSplit(split(0, 1)), undefined);
    assert.strictEqual(decodeSplit(split(501, 1)), undefined);
    assert.strictEqual(decodeSplit(split(1, 0)), undefined);
  });

  it(`keeps a split whose entry count is within one to five hundred (spec/contracts/solanaPrize.md, "Anyone proposes its own staged list, with the split signer's attestation, as the split once the window has ended and at least 72 hours before the backstop")`, () => {
    assert.strictEqual(decodeSplit(split(0, 0))?.count, 0);
    assert.strictEqual(decodeSplit(split(1, 1))?.count, 1);
    assert.strictEqual(decodeSplit(split(500, 1))?.count, 500);
  });
});
