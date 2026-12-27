// spec/contracts/solanaPrize.md, "The signer becomes the owner of a prize over an allowed mint whose window ends in the future and whose payout deadline falls 14 to 90 days after it"
import { assert, describe, it } from "@effect/vitest";
import { accountDiscriminator } from "../src/chain/solana/accounts.ts";
import { decodePrize } from "../src/chain/solana/prize/accounts.ts";

function prize(ownerByte: number, idByte: number, mintByte: number, stated: bigint): Uint8Array {
  const data = new Uint8Array(256);
  data.set(accountDiscriminator("Prize"), 0);
  data[8] = ownerByte;
  data[40] = idByte;
  data[72] = mintByte;
  new DataView(data.buffer).setBigUint64(129, stated, true);
  return data;
}

describe("solana prize decoding", () => {
  it(`refuses a prize with no owner, no prize id, no mint, or no stated amount (spec/contracts/solanaPrize.md, "The signer becomes the owner of a prize over an allowed mint whose window ends in the future and whose payout deadline falls 14 to 90 days after it")`, () => {
    assert.strictEqual(decodePrize(prize(0, 1, 1, 100n)), undefined);
    assert.strictEqual(decodePrize(prize(1, 0, 1, 100n)), undefined);
    assert.strictEqual(decodePrize(prize(1, 1, 0, 100n)), undefined);
    assert.strictEqual(decodePrize(prize(1, 1, 1, 0n)), undefined);
  });

  it(`keeps a prize the program can hold (spec/contracts/solanaPrize.md, "The signer becomes the owner of a prize over an allowed mint whose window ends in the future and whose payout deadline falls 14 to 90 days after it")`, () => {
    assert.strictEqual(decodePrize(prize(1, 1, 1, 100n))?.statedAmount, 100n);
    assert.strictEqual(decodePrize(prize(1, 1, 1, 1n))?.statedAmount, 1n);
  });
});
