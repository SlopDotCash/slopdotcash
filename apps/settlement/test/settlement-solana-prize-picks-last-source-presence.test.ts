// spec/contracts/solanaPrize.md, "The owner commits attested picks from its own staged list between the window end and the payout deadline, and the batch reserves its total at once"
import { assert, describe, it } from "@effect/vitest";
import { accountDiscriminator } from "../src/chain/solana/accounts.ts";
import { decodePrize } from "../src/chain/solana/prize/accounts.ts";

function prize(picksBatches: number, lastPickSource: number): Uint8Array {
  const data = new Uint8Array(256);
  const view = new DataView(data.buffer);
  data.set(accountDiscriminator("Prize"), 0);
  data[8] = 1;
  data[72] = 2;
  view.setUint32(217, picksBatches, true);
  data[221] = lastPickSource;
  return data;
}

describe("solana prize decoding", () => {
  it(`refuses a prize whose picks batches and last pick source disagree (spec/contracts/solanaPrize.md, "The owner commits attested picks from its own staged list between the window end and the payout deadline, and the batch reserves its total at once")`, () => {
    assert.strictEqual(decodePrize(prize(0, 1)), undefined);
    assert.strictEqual(decodePrize(prize(1, 0)), undefined);
    assert.strictEqual(decodePrize(prize(3, 0)), undefined);
  });

  it(`keeps a prize the program can hold (spec/contracts/solanaPrize.md, "The owner commits attested picks from its own staged list between the window end and the payout deadline, and the batch reserves its total at once")`, () => {
    assert.notStrictEqual(decodePrize(prize(0, 0)), undefined);
    assert.notStrictEqual(decodePrize(prize(1, 1)), undefined);
    assert.notStrictEqual(decodePrize(prize(3, 1)), undefined);
  });
});
