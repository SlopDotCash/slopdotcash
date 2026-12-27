// spec/contracts/solanaPrize.md, "Anyone commits each entry of a committed list once, with its proof, and the award's clock is its list's commit time"
import { assert, describe, it } from "@effect/vitest";
import { accountDiscriminator } from "../src/chain/solana/accounts.ts";
import { decodePicksBatch } from "../src/chain/solana/prize/accounts.ts";

function batch(count: number): Uint8Array {
  const data = new Uint8Array(106);
  data.set(accountDiscriminator("PicksBatch"), 0);
  data[40] = 1;
  const view = new DataView(data.buffer);
  view.setUint32(84, count, true);
  return data;
}

describe("solana prize picks batch decoding", () => {
  it(`refuses a picks batch whose entry count is outside one to fifty (spec/contracts/solanaPrize.md, "Anyone commits each entry of a committed list once, with its proof, and the award's clock is its list's commit time")`, () => {
    assert.strictEqual(decodePicksBatch(batch(0)), undefined);
    assert.strictEqual(decodePicksBatch(batch(51)), undefined);
  });

  it(`keeps a picks batch whose entry count is within one to fifty (spec/contracts/solanaPrize.md, "Anyone commits each entry of a committed list once, with its proof, and the award's clock is its list's commit time")`, () => {
    assert.strictEqual(decodePicksBatch(batch(1))?.count, 1);
    assert.strictEqual(decodePicksBatch(batch(50))?.count, 50);
  });
});
